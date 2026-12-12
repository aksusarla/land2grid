// Edge Function: company-check
//
// A quick, free authenticity check on a new registration's email domain,
// run in the background when staff open admin.html > Users. It looks at
// public signals only and never contacts the person:
//
//   - disposable: is the domain on the community list of about 11,000
//     throwaway email services?
//   - mail: does the domain have a mail server (MX record)?
//   - website: is there a live website on the domain, and is it a parked
//     "domain for sale" page?
//   - age: when was the domain registered (public RDAP registry data)?
//   - name: does the domain resemble the company name they typed?
//   - known: is the domain listed on one of your companies?
//
// The result is a rating (strong / check / risky) plus the individual
// signals, saved on the user's profile for staff to see. It's advice for
// the person approving, never an automatic decision.
//
// Body (JSON), POST only, staff (admin or BD) only:
//   { "pending": true }            check pending users not yet checked (max 15)
//   { "userIds": ["<uuid>", ...] } check (or re-check) these users (max 15)

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DISPOSABLE_LIST_URL =
  "https://raw.githubusercontent.com/disposable-email-domains/disposable-email-domains/main/disposable_email_blocklist.conf";
let disposableCache: { set: Set<string>; at: number } | null = null;

// Second-level suffixes, so mail.acme.co.in is judged as acme.co.in.
const TWO_LEVEL = new Set([
  "co.in", "net.in", "org.in", "firm.in", "gen.in", "ind.in", "ac.in", "edu.in", "res.in", "gov.in", "nic.in",
  "co.uk", "org.uk", "ac.uk", "com.au", "net.au", "com.sg", "com.my", "co.jp", "co.kr", "com.cn", "com.hk",
  "co.nz", "com.br", "co.za", "com.sa", "com.np", "com.bd", "com.lk", "com.pk", "ae.org", "co.ae",
]);
const COMPANY_STOPWORDS = new Set([
  "pvt", "private", "ltd", "limited", "llp", "llc", "inc", "plc", "gmbh", "co", "company", "corp", "corporation",
  "the", "and", "of", "india", "indian", "group", "holdings", "services", "solutions", "enterprises", "international",
]);
const PARKED_HINTS = [
  "domain is for sale", "buy this domain", "this domain may be for sale", "parked free", "domain parking",
  "sedoparking", "godaddy.com/domainsearch", "hugedomains", "dan.com", "afternic", "parkingcrew", "bodis.com",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const SECRET_KEY = readDefaultKey("SUPABASE_SECRET_KEYS") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const PUBLISHABLE_KEY = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const authHeader = req.headers.get("Authorization") ?? "";
  if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in first." }, 401);

  const callerClient = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: callerData, error: callerErr } = await callerClient.auth.getUser();
  if (callerErr || !callerData.user) return json({ error: "Not signed in." }, 401);

  const admin = createClient(SUPABASE_URL, SECRET_KEY);
  const { data: caller } = await admin.from("profiles").select("role, status").eq("id", callerData.user.id).single();
  if (!caller || caller.status !== "approved" || (caller.role !== "admin" && caller.role !== "bd")) {
    return json({ error: "Staff access required." }, 403);
  }

  let body: { pending?: boolean; userIds?: string[] };
  try { body = await req.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }

  let query = admin.from("profiles").select("id, email, company_name, status, verification").limit(15);
  if (Array.isArray(body.userIds) && body.userIds.length) {
    query = query.in("id", body.userIds.slice(0, 15).map(String));
  } else if (body.pending) {
    query = query.eq("status", "pending").is("verification_checked_at", null);
  } else {
    return json({ error: "Send { pending: true } or { userIds: [...] }." }, 400);
  }
  const { data: targets, error: tErr } = await query;
  if (tErr) return json({ error: tErr.message }, 400);
  if (!targets || !targets.length) return json({ ok: true, checked: 0, results: [] });

  const { data: companies } = await admin.from("companies").select("name, email_domains");
  const disposable = await loadDisposable();

  const results = await Promise.all(targets.map(async (t) => {
    const verification = await checkOne(t.email ?? "", t.company_name ?? "", companies ?? [], disposable);
    await admin.from("profiles")
      .update({ verification, verification_checked_at: new Date().toISOString() })
      .eq("id", t.id);
    return { id: t.id, verification };
  }));
  return json({ ok: true, checked: results.length, results });
});

type Signal = { ok: boolean | null; label: string; detail?: string };

async function checkOne(
  email: string,
  companyName: string,
  companies: { name: string; email_domains: string[] | null }[],
  disposable: Set<string> | null,
) {
  const emailDomain = (email.split("@")[1] ?? "").toLowerCase().trim();
  const domain = registrable(emailDomain);
  const signals: Record<string, Signal> = {};
  let score = 0;

  // Known company
  const known = companies.find((c) => (c.email_domains ?? []).map((d) => d.toLowerCase()).some((d) => d === emailDomain || d === domain));
  if (known) {
    signals.known = { ok: true, label: "Domain belongs to a listed company", detail: known.name };
    score += 3;
  }

  // Disposable
  const isDisposable = disposable ? (disposable.has(emailDomain) || disposable.has(domain)) : null;
  signals.disposable = isDisposable === null
    ? { ok: null, label: "Disposable-domain list unavailable" }
    : isDisposable
      ? { ok: false, label: "Throwaway email service" }
      : { ok: true, label: "Not a throwaway email service" };

  const [mx, site, age] = await Promise.all([checkMx(emailDomain, domain), checkWebsite(domain), checkAge(domain)]);

  // Mail server
  if (mx === null) signals.mail = { ok: null, label: "Couldn't check mail server" };
  else if (mx.length) {
    const provider = /google|googlemail/i.test(mx.join(" ")) ? "Google Workspace"
      : /outlook|microsoft/i.test(mx.join(" ")) ? "Microsoft 365"
      : /zoho/i.test(mx.join(" ")) ? "Zoho Mail" : "";
    signals.mail = { ok: true, label: "Receives email", detail: provider || mx[0] };
    score += provider ? 1 : 0;
  } else {
    signals.mail = { ok: false, label: "No mail server on this domain" };
    score -= 3;
  }

  // Website
  if (site.ok && site.parked) { signals.website = { ok: false, label: "Website looks like a parked or for-sale page", detail: site.url }; score -= 2; }
  else if (site.ok) { signals.website = { ok: true, label: "Live company website", detail: site.title ? `${site.title}` : site.url }; score += 2; }
  else { signals.website = { ok: false, label: "No website found on the domain" }; score -= 1; }

  // Domain age
  if (age === null) signals.age = { ok: null, label: "Domain age unavailable" };
  else {
    const years = age / 365.25;
    const nice = years >= 1 ? `${Math.floor(years)} year${Math.floor(years) === 1 ? "" : "s"}` : `${age} days`;
    if (years >= 3) { signals.age = { ok: true, label: `Domain registered ${nice} ago` }; score += 2; }
    else if (years >= 1) { signals.age = { ok: true, label: `Domain registered ${nice} ago` }; score += 1; }
    else if (age < 90) { signals.age = { ok: false, label: `Domain registered only ${nice} ago` }; score -= 2; }
    else signals.age = { ok: null, label: `Domain registered ${nice} ago` };
  }

  // Name match
  const nm = nameMatch(companyName, domain, site.title ?? "");
  if (nm === "strong") { signals.name = { ok: true, label: "Domain matches the company name" }; score += 2; }
  else if (nm === "partial") { signals.name = { ok: true, label: "Domain partly matches the company name" }; score += 1; }
  else signals.name = { ok: null, label: "Domain doesn't obviously match the company name" };

  let rating: "strong" | "check" | "risky" = score >= 4 ? "strong" : score >= 1 ? "check" : "risky";
  if (isDisposable || (mx !== null && !mx.length)) rating = "risky";

  return { rating, score, domain, signals, checked_at: new Date().toISOString() };
}

function registrable(d: string): string {
  const parts = d.split(".").filter(Boolean);
  if (parts.length <= 2) return parts.join(".");
  const last2 = parts.slice(-2).join(".");
  return TWO_LEVEL.has(last2) ? parts.slice(-3).join(".") : last2;
}

function nameMatch(company: string, domain: string, title: string): "strong" | "partial" | "none" {
  const label = domain.split(".")[0].replace(/[^a-z0-9]/g, "");
  const tokens = company.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter((w) => w.length >= 2 && !COMPANY_STOPWORDS.has(w));
  if (!label || !tokens.length) return "none";
  const joined = tokens.join("");
  const acronym = tokens.map((w) => w[0]).join("");
  if (label === joined || joined.startsWith(label) && label.length >= 4 || label.startsWith(joined)) return "strong";
  if (tokens.length >= 2 && (label === acronym || label.startsWith(acronym) && acronym.length >= 3)) return "strong";
  const hits = tokens.filter((w) => w.length >= 3 && label.includes(w)).length;
  if (hits >= 2 || (hits === 1 && tokens.length === 1)) return "strong";
  if (hits === 1) return "partial";
  const t = title.toLowerCase();
  if (t && tokens.filter((w) => w.length >= 3).some((w) => t.includes(w))) return "partial";
  return "none";
}

async function timed(url: string, init: RequestInit = {}, ms = 6000) {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal, redirect: "follow" }); }
  finally { clearTimeout(id); }
}

async function checkMx(emailDomain: string, domain: string): Promise<string[] | null> {
  for (const name of Array.from(new Set([emailDomain, domain]))) {
    try {
      const r = await timed(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=MX`, { headers: { accept: "application/dns-json" } }, 4000);
      if (!r.ok) return null;
      const j = await r.json();
      const answers = (j.Answer ?? []).filter((a: { type: number }) => a.type === 15).map((a: { data: string }) => String(a.data).split(" ").pop()?.replace(/\.$/, "") ?? "");
      if (answers.length) return answers;
    } catch { return null; }
  }
  return [];
}

async function checkWebsite(domain: string): Promise<{ ok: boolean; parked?: boolean; title?: string; url?: string }> {
  for (const url of [`https://${domain}`, `https://www.${domain}`, `http://${domain}`]) {
    try {
      const r = await timed(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; company-check)" } }, 6000);
      if (r.status >= 400) continue;
      const html = (await r.text()).slice(0, 200_000);
      const title = (html.match(/<title[^>]*>([^<]{0,200})<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ").trim();
      const lower = html.toLowerCase();
      const parked = PARKED_HINTS.some((h) => lower.includes(h)) || html.length < 300;
      return { ok: true, parked, title, url: r.url };
    } catch { /* try next */ }
  }
  return { ok: false };
}

async function checkAge(domain: string): Promise<number | null> {
  try {
    const r = await timed(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { headers: { accept: "application/rdap+json" } }, 6000);
    if (!r.ok) return null;
    const j = await r.json();
    const reg = (j.events ?? []).find((e: { eventAction: string }) => e.eventAction === "registration");
    if (!reg?.eventDate) return null;
    const days = Math.floor((Date.now() - new Date(reg.eventDate).getTime()) / 86_400_000);
    return days >= 0 ? days : null;
  } catch { return null; }
}

async function loadDisposable(): Promise<Set<string> | null> {
  if (disposableCache && Date.now() - disposableCache.at < 6 * 3600_000) return disposableCache.set;
  try {
    const r = await timed(DISPOSABLE_LIST_URL, {}, 6000);
    if (!r.ok) return disposableCache?.set ?? null;
    const set = new Set((await r.text()).split("\n").map((l) => l.trim().toLowerCase()).filter((l) => l && !l.startsWith("#")));
    disposableCache = { set, at: Date.now() };
    return set;
  } catch { return disposableCache?.set ?? null; }
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
}

function readDefaultKey(envVar: string): string | null {
  const raw = Deno.env.get(envVar);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed.default ?? Object.values(parsed)[0] ?? null;
  } catch { return null; }
}

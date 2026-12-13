// Edge Function: weekly-digest
//
// Emails each approved partner a summary of the past week on their
// company's projects: step changes, status changes, documents uploaded
// and reviewed, and notes from the land2grid team. Partners with no
// updates that week get nothing; partners who switched the weekly
// email off on the Updates tab get nothing.
//
// Two ways to call it (POST, JSON body):
//   1. The weekly schedule (pg_cron, see the end of
//      supabase/migrations/20261213b_workspace_updates.sql) sends the
//      header  x-digest-secret: <DIGEST_SECRET>  and body {}. This sends
//      the emails. Add {"dry": true} to see who would get what without
//      sending anything.
//   2. A signed-in admin or BD user from the Updates tab, with their own
//      session token, always as a dry run: {"dry": true, "days": 7}.
//      Returns the list of emails and the HTML of the first one, so the
//      team can preview this week's email. Nothing is sent.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   RESEND_API_KEY   API key from resend.com (the same provider the
//                    auth emails use, see docs/AUTH_SETUP.md)
//   DIGEST_SECRET    a long random string; the schedule sends it
//   DIGEST_FROM      optional, default "land2grid <updates@land2grid.com>"
//   SITE_URL         optional, default "https://land2grid.com"
// SUPABASE_URL and the service key are provided by Supabase.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version, x-digest-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

type Update = {
  id: string; project_id: string; kind: string; title: string; body: string | null;
  meta: Record<string, unknown>; author_name: string | null; created_at: string;
};
type Project = { id: string; name: string; state: string; capacity: number; company_id: string | null };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
  const SECRET_KEY = readDefaultKey("SUPABASE_SECRET_KEYS") ?? Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const PUBLISHABLE_KEY = readDefaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const DIGEST_SECRET = Deno.env.get("DIGEST_SECRET") ?? "";
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
  const FROM = Deno.env.get("DIGEST_FROM") ?? "land2grid <updates@land2grid.com>";
  const SITE = (Deno.env.get("SITE_URL") ?? "https://land2grid.com").replace(/\/$/, "");

  let body: { dry?: boolean; days?: number } = {};
  try { body = await req.json(); } catch { body = {}; }
  const days = Math.min(31, Math.max(1, Number(body.days) || 7));
  let dry = !!body.dry;

  const admin = createClient(SUPABASE_URL, SECRET_KEY);

  // Who is calling?
  const secretHeader = req.headers.get("x-digest-secret") ?? "";
  if (DIGEST_SECRET && secretHeader && timingSafeEqual(secretHeader, DIGEST_SECRET)) {
    // The schedule. Sends unless dry.
  } else {
    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Not allowed." }, 401);
    const caller = createClient(SUPABASE_URL, PUBLISHABLE_KEY, { global: { headers: { Authorization: auth } } });
    const { data: u } = await caller.auth.getUser();
    if (!u?.user) return json({ error: "Not signed in." }, 401);
    const { data: prof } = await admin.from("profiles").select("role,status").eq("id", u.user.id).single();
    if (!prof || prof.status !== "approved" || (prof.role !== "admin" && prof.role !== "bd")) {
      return json({ error: "Admin or BD access required." }, 403);
    }
    dry = true; // people can preview, never send
  }
  if (!dry && !RESEND_API_KEY) return json({ error: "RESEND_API_KEY isn't set." }, 500);

  const since = new Date(Date.now() - days * 86400000).toISOString();

  const [{ data: partners }, { data: optOuts }, { data: projects }, { data: updates }, { data: companies }] = await Promise.all([
    admin.from("profiles").select("id,email,full_name,company_id").eq("status", "approved").eq("role", "partner").not("company_id", "is", null),
    admin.from("notification_prefs").select("user_id").eq("weekly_digest", false),
    admin.from("projects").select("id,name,state,capacity,company_id").not("company_id", "is", null),
    admin.from("project_updates").select("*").gte("created_at", since).order("created_at", { ascending: true }),
    admin.from("companies").select("id,name"),
  ]);

  const off = new Set((optOuts ?? []).map((r: { user_id: string }) => r.user_id));
  const projById = new Map<string, Project>();
  (projects ?? []).forEach((p: Project) => projById.set(p.id, p));
  const companyName = new Map<string, string>();
  (companies ?? []).forEach((c: { id: string; name: string }) => companyName.set(c.id, c.name));

  // Updates grouped by company, then project.
  const byCompany = new Map<string, Map<string, Update[]>>();
  for (const u of (updates ?? []) as Update[]) {
    const p = projById.get(u.project_id);
    if (!p || !p.company_id) continue;
    if (!byCompany.has(p.company_id)) byCompany.set(p.company_id, new Map());
    const m = byCompany.get(p.company_id)!;
    if (!m.has(p.id)) m.set(p.id, []);
    m.get(p.id)!.push(u);
  }

  // Step titles from the published roadmaps, for "Moved to step ..." lines.
  const titles = await stepTitles(admin, [...new Set([...byCompany.values()].flatMap((m) => [...m.keys()].map((id) => projById.get(id)!.state)))]);

  const results: Array<{ email: string; projects: number; updates: number; status: string }> = [];
  let previewHtml = "";
  for (const person of partners ?? []) {
    if (off.has(person.id)) { results.push({ email: person.email, projects: 0, updates: 0, status: "switched off" }); continue; }
    const m = byCompany.get(person.company_id);
    if (!m || !m.size) { results.push({ email: person.email, projects: 0, updates: 0, status: "nothing new" }); continue; }
    const count = [...m.values()].reduce((n, l) => n + l.length, 0);
    const html = renderEmail({ person, company: companyName.get(person.company_id) ?? "", groups: m, projById, titles, site: SITE, days });
    const text = renderText({ groups: m, projById, titles, site: SITE });
    if (!previewHtml) previewHtml = html;
    if (dry) { results.push({ email: person.email, projects: m.size, updates: count, status: "would send" }); continue; }
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: FROM, to: [person.email],
        subject: `Your projects this week: ${count} update${count === 1 ? "" : "s"}`,
        html, text,
        headers: { "List-Unsubscribe": `<${SITE}/portal-updates.html#email>` },
      }),
    });
    results.push({ email: person.email, projects: m.size, updates: count, status: r.ok ? "sent" : `failed (${r.status})` });
  }

  return json({ dry, days, since, results, previewHtml: dry ? previewHtml : undefined });
});

// ---------------- Roadmap step titles ----------------
function slug(s: string) { return String(s || "").trim().replace(/\s+/g, "-").toLowerCase(); }

async function stepTitles(admin: SupabaseClient, states: string[]) {
  const out = new Map<string, Map<string, { n: number; t: string }>>();
  for (const st of states) {
    try {
      const { data } = await admin.storage.from("partner-files").download(`states/${slug(st)}.html`);
      if (!data) continue;
      const D = parseData(await data.text());
      const s = D?.states?.[0];
      if (!s) continue;
      const lib: Record<string, { r?: number; l?: number }> = {};
      (D.lib?.steps ?? []).forEach((x: { id: string }) => (lib[x.id] = x));
      (s.extra ?? []).forEach((x: { id: string }) => (lib[x.id] = x));
      const order = Object.keys(s.steps).filter((k) => lib[k]).sort((a, b) =>
        ((lib[a].r ?? 0) - (lib[b].r ?? 0)) || ((lib[a].l ?? 0) - (lib[b].l ?? 0)) || (a < b ? -1 : 1));
      const m = new Map<string, { n: number; t: string }>();
      order.forEach((k, i) => m.set(k, { n: i + 1, t: s.steps[k].t || k }));
      out.set(st, m);
    } catch { /* roadmap not published: fall back to the step id */ }
  }
  return out;
}

function parseData(html: string) {
  const start = html.indexOf("const D=");
  if (start === -1) return null;
  const i = html.indexOf("{", start);
  let depth = 0, inStr = false, bs = false;
  for (let j = i; j < html.length; j++) {
    const c = html[j];
    if (inStr) { if (bs) bs = false; else if (c === "\\") bs = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0) { try { return JSON.parse(html.slice(i, j + 1)); } catch { return null; } } }
  }
  return null;
}

// ---------------- Email ----------------
function esc(s: unknown) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}

function lineFor(u: Update, p: Project, titles: Map<string, Map<string, { n: number; t: string }>>) {
  if (u.kind === "step") {
    const id = (u.meta?.step as string) ?? "";
    const t = titles.get(p.state)?.get(id);
    if (t) return `Moved to step ${t.n}: ${t.t}`;
  }
  return u.title;
}

const KIND_LABEL: Record<string, string> = { step: "Roadmap", status: "Status", file: "Document", review: "Review", note: "Note" };

function renderEmail(o: {
  person: { full_name?: string | null; email: string }; company: string; groups: Map<string, Update[]>;
  projById: Map<string, Project>; titles: Map<string, Map<string, { n: number; t: string }>>; site: string; days: number;
}) {
  const F = "'Helvetica Neue',Helvetica,Arial,sans-serif";
  const first = (o.person.full_name ?? "").trim().split(/\s+/)[0];
  const blocks = [...o.groups.entries()].map(([pid, list]) => {
    const p = o.projById.get(pid)!;
    const rows = list.slice(-12).reverse().map((u) =>
      `<tr><td style="padding:8px 0;border-top:1px solid #e9ebe6;font-family:${F};font-size:12px;color:#76847d;width:84px;vertical-align:top;">${esc(KIND_LABEL[u.kind] ?? "")}</td>` +
      `<td style="padding:8px 0;border-top:1px solid #e9ebe6;font-family:${F};font-size:14px;line-height:1.5;color:#0f2219;">${esc(lineFor(u, p, o.titles))}` +
      (u.body ? `<br><span style="color:#4a5a52;">${esc(u.body)}</span>` : "") + `</td></tr>`).join("");
    const more = list.length > 12 ? `<p style="margin:6px 0 0;font-family:${F};font-size:12px;color:#76847d;">and ${list.length - 12} more</p>` : "";
    return `<h2 style="margin:26px 0 2px;font-family:Archivo,${F};font-size:18px;font-weight:600;color:#16332a;">${esc(p.name)}</h2>` +
      `<p style="margin:0 0 8px;font-family:${F};font-size:13px;color:#76847d;">${esc(p.state)} &middot; ${esc(p.capacity)} MW</p>` +
      `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${rows}</table>${more}`;
  }).join("");
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>Your projects this week</title></head>
<body style="margin:0;padding:0;background-color:#f3f4f1;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3f4f1"><tr><td align="center" style="padding:32px 16px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
<tr><td bgcolor="#16332a" style="background-color:#16332a;padding:22px 40px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td align="left"><a href="${o.site}"><img src="${o.site}/assets/brand/land2grid-logo_dark.png" width="150" alt="land2grid" style="display:block;border:0;width:150px;height:auto;"></a></td>
<td align="right" style="font-family:${F};font-size:11px;letter-spacing:1.6px;text-transform:uppercase;color:#b5c2ba;">Weekly update</td></tr></table></td></tr>
<tr><td bgcolor="#fbbf24" style="background-color:#fbbf24;height:3px;line-height:3px;font-size:3px;">&nbsp;</td></tr>
<tr><td bgcolor="#ffffff" style="background-color:#ffffff;padding:34px 40px 36px;border-left:1px solid #dadfd9;border-right:1px solid #dadfd9;">
<h1 style="margin:0 0 12px;font-family:Archivo,${F};font-size:24px;line-height:1.25;font-weight:700;color:#16332a;">Your projects this week</h1>
<p style="margin:0;font-family:${F};font-size:15px;line-height:1.65;color:#4a5a52;">${first ? `Hello ${esc(first)}, here` : "Here"} is what moved on ${esc(o.company || "your")} projects with land2grid in the last ${o.days} days.</p>
${blocks}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;"><tr><td bgcolor="#16332a" style="background-color:#16332a;border-radius:2px;">
<a href="${o.site}/portal-updates.html" style="display:inline-block;padding:14px 28px;font-family:${F};font-size:15px;font-weight:600;line-height:1;color:#ffffff;text-decoration:none;">Open your workspace&nbsp;&rarr;</a></td></tr></table>
</td></tr>
<tr><td bgcolor="#16332a" style="background-color:#16332a;padding:26px 40px 28px;font-family:${F};">
<img src="${o.site}/assets/brand/land2grid-logo_dark.png" width="120" alt="land2grid" style="display:block;border:0;width:120px;height:auto;margin:0 0 10px;">
<p style="margin:0 0 14px;font-size:12px;line-height:1.6;color:#b5c2ba;">Land, grid connectivity and offtake for renewable projects in India, from land to grid to power buyer.</p>
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td style="border-top:1px solid #fbbf24;width:40px;height:1px;line-height:1px;font-size:1px;">&nbsp;</td></tr></table>
<p style="margin:14px 0 0;font-size:11px;line-height:1.6;color:#b5c2ba;">You get this weekly because you're a partner on these projects. <a href="${o.site}/portal-updates.html#email" style="color:#fbbf24;text-decoration:none;">Switch it off</a>.<br>WeWork Manyata Tech Park, Bengaluru 560045, India &middot; <a href="${o.site}" style="color:#fbbf24;text-decoration:none;">land2grid.com</a></p>
</td></tr></table></td></tr></table></body></html>`;
}

function renderText(o: { groups: Map<string, Update[]>; projById: Map<string, Project>; titles: Map<string, Map<string, { n: number; t: string }>>; site: string }) {
  const parts = [...o.groups.entries()].map(([pid, list]) => {
    const p = o.projById.get(pid)!;
    return `${p.name} (${p.state}, ${p.capacity} MW)\n` +
      list.slice().reverse().map((u) => `- ${lineFor(u, p, o.titles)}${u.body ? `: ${u.body}` : ""}`).join("\n");
  });
  return `Your projects this week\n\n${parts.join("\n\n")}\n\nOpen your workspace: ${o.site}/portal-updates.html\nSwitch these emails off: ${o.site}/portal-updates.html#email\n`;
}

// ---------------- Helpers ----------------
function timingSafeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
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
  } catch {
    return null;
  }
}

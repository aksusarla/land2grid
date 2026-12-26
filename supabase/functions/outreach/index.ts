// Edge Function: outreach
//
// Drafts and sends the team's outreach emails. See docs/OUTREACH.md.
//
// POST, JSON body {"action": ...}:
//   run       The schedule only (header x-outreach-secret). Reads the
//             mailbox for replies and bounces, sends the next approved
//             emails, and writes what happened to the Google Sheet.
//   contacts  The people in the sheet who have an email address.
//   draft     {"ids": [...], "with": "claude" | "template", "note": ""}
//             One email for contacts that share an address, saved as a draft.
//   check     Tests each connection without sending anything.
//   test      Sends one sample to the signed-in person's own address.
// All but "run" need a signed-in, approved admin or BD account.
//
// Deploy with JWT verification off: the schedule has no user session,
// and this file checks every caller itself.
//
// Secrets (Supabase > Edge Functions > Secrets):
//   OUTREACH_SECRET        a long random string; the schedule sends it
//   OUTREACH_MAIL_USER     the mailbox emails are sent from
//   OUTREACH_MAIL_PASS     its password (for Google, an app password)
//   OUTREACH_SHEET_URL     the web app address of docs/outreach-sheet-script.gs
//   OUTREACH_SHEET_SECRET  the secret set in that script
//   ANTHROPIC_API_KEY      optional; without it only templates work
//   OUTREACH_SMTP_HOST, OUTREACH_IMAP_HOST, SITE_URL  optional
// SUPABASE_URL and the keys are provided by Supabase.

import { createClient, SupabaseClient } from "npm:@supabase/supabase-js@2";
import nodemailer from "npm:nodemailer@10.6.8";
import { isBounceSender, match, readInbox, type Watched } from "./mailbox.ts";
import { fillTemplate, type Person, type Sheet, writeWithClaude } from "./write.ts";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const env = (k: string, d = "") => Deno.env.get(k) ?? d;
const SITE = env("SITE_URL", "https://land2grid.com").replace(/\/$/, "");
const MAIL = {
  user: env("OUTREACH_MAIL_USER"), pass: env("OUTREACH_MAIL_PASS"),
  // Google Workspace by default. Not GoDaddy or Resend: their terms rule out
  // first-contact email (docs/OUTREACH.md). Supabase blocks ports 25 and 587.
  smtp: env("OUTREACH_SMTP_HOST", "smtp.gmail.com"), smtpPort: Number(env("OUTREACH_SMTP_PORT", "465")),
  imap: env("OUTREACH_IMAP_HOST", "imap.gmail.com"), imapPort: Number(env("OUTREACH_IMAP_PORT", "993")),
};
const PER_RUN = 2;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS_HEADERS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let body: { action?: string; ids?: unknown; with?: string; note?: string } = {};
  try { body = await req.json(); } catch { /* handled as an unknown action */ }

  const admin = createClient(env("SUPABASE_URL"), readDefaultKey("SUPABASE_SECRET_KEYS") ?? env("SUPABASE_SERVICE_ROLE_KEY"));
  try {
    if (body.action === "run") {
      const secret = env("OUTREACH_SECRET");
      if (!secret || !timingSafeEqual(req.headers.get("x-outreach-secret") ?? "", secret)) return json({ error: "Not allowed." }, 401);
      return json(await run(admin));
    }

    const auth = req.headers.get("Authorization") ?? "";
    if (!auth.startsWith("Bearer ")) return json({ error: "Not signed in." }, 401);
    const caller = createClient(env("SUPABASE_URL"), readDefaultKey("SUPABASE_PUBLISHABLE_KEYS") ?? env("SUPABASE_ANON_KEY"), { global: { headers: { Authorization: auth } } });
    const { data: u } = await caller.auth.getUser(auth.slice(7));
    if (!u?.user) return json({ error: "Not signed in." }, 401);
    const { data: me } = await admin.from("profiles").select("role,status,full_name,email").eq("id", u.user.id).single();
    if (!me || me.status !== "approved" || (me.role !== "admin" && me.role !== "bd")) return json({ error: "Admin or BD access required." }, 403);

    if (body.action === "contacts") {
      const s = await readSheet();
      return json({ people: s.people.filter((p) => p.email), total: s.people.length, claude: !!env("ANTHROPIC_API_KEY") });
    }
    if (body.action === "draft") return await draft(caller, me.full_name ?? "", body);
    if (body.action === "check") return json(await check());
    if (body.action === "test") {
      await smtp().sendMail(compose({
        to: me.email, to_name: me.full_name ?? "", sender_name: me.full_name || "land2grid", subject: "Test from the Outreach page",
        body: "This is a test. If it is in your inbox and not in spam, sending works.\n\nTo see how it was checked, open the original message and look for SPF, DKIM and DMARC. Each should say pass.",
        optout_token: null, message_id: null, followup: false,
      }, newMessageId()));
      return json({ sent_to: me.email });
    }
    return json({ error: "Unknown action." }, 400);
  } catch (e) {
    console.error("outreach", body.action, e);
    return json({ error: e instanceof Error ? e.message : "Something went wrong." }, 500);
  }
});

// ---------------- Drafting ----------------
async function draft(caller: SupabaseClient, sender: string, body: { ids?: unknown; with?: string; note?: string }) {
  const name = sender.trim();
  if (!name) return json({ error: "Add your full name to your account first. Emails are signed with it." }, 400);
  const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
  const s = await readSheet();
  const people = s.people.filter((p) => ids.includes(p.id));
  const to = people[0]?.email;
  if (!to || people.some((p) => p.email !== to)) return json({ error: "Pick contacts that share one email address." }, 400);
  if (people.some((p) => p.status === "Do not contact")) return json({ error: "The sheet says not to contact them." }, 400);
  const key = env("ANTHROPIC_API_KEY");
  if (body.with === "claude" && !key) return json({ error: "Claude isn't connected yet. Use the template, or add ANTHROPIC_API_KEY." }, 400);
  const d = body.with === "claude"
    ? await writeWithClaude(key, s, people, name, String(body.note ?? "").slice(0, 1000))
    : fillTemplate(s, people, name);
  // Saved as the signed-in person, so the database's own rules apply.
  const { data, error } = await caller.from("outreach_emails").insert({
    contact_ids: people.map((p) => p.id), to_email: to, contact_group: people[0].group,
    to_name: people.length === 1 ? people[0].who : `${people[0].office.replace(/ listing.*$/i, "")}, ${people.length} contacts`, ...d,
  }).select().single();
  if (error) {
    return json({ error: /one_live/.test(error.message) ? "There is already an email to this address."
      : /do_not_email/.test(error.message) ? "This address asked not to be emailed." : error.message }, 409);
  }
  return json({ email: data });
}

// ---------------- The scheduled run ----------------
async function run(admin: SupabaseClient) {
  const problems: string[] = [];
  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await admin.rpc(fn, args);
    if (error) throw new Error(`${fn}: ${error.message}`);
    return data;
  };
  const live = async (statuses: string[]) => {
    const { data, error } = await admin.from("outreach_emails").select("id,to_email,message_id,sent_at,contact_ids,status").in("status", statuses).limit(1000);
    if (error) throw new Error(error.message);
    return data as Array<{ id: string; to_email: string; message_id: string | null; sent_at: string; contact_ids: string[]; status: string }>;
  };

  // 1. Replies and bounces. No follow-up goes out unless this worked.
  let repliesChecked = false;
  try {
    const watched: Watched[] = (await live(["sent"])).map((e) => ({ id: e.id, to: e.to_email, messageId: e.message_id ?? "", sentAt: e.sent_at }));
    if (watched.length) {
      const { data: st } = await admin.from("outreach_settings").select("last_reply_check_at").eq("id", 1).single();
      const first = watched.reduce((a, w) => w.sentAt < a ? w.sentAt : a, watched[0].sentAt);
      const from = st?.last_reply_check_at && st.last_reply_check_at > first ? st.last_reply_check_at : first;
      const to = new Set(watched.map((w) => w.to));
      const mail = await readInbox({ host: MAIL.imap, port: MAIL.imapPort, user: MAIL.user, pass: MAIL.pass }, new Date(Date.parse(from) - 2 * 86400000),
        (m) => isBounceSender(m) || to.has(m.from) || watched.some((w) => w.messageId && m.refs.includes(w.messageId)));
      for (const o of match(mail, watched)) await call("outreach_event", { p_id: o.id, p_event: o.event, p_note: o.note || null });
    }
    repliesChecked = true;
  } catch (e) {
    problems.push("Couldn't check for replies, so follow-ups are waiting: " + msg(e));
  }

  // 2. The sheet has the last word: someone may have called since.
  let sheetRead = false;
  try {
    const status = new Map((await readSheet()).people.map((p) => [p.id, p.status]));
    for (const e of await live(["approved", "sent"])) {
      const st = e.contact_ids.map((id) => status.get(id) ?? "");
      if (st.includes("Do not contact")) await call("outreach_event", { p_id: e.id, p_event: "cancelled", p_note: "The sheet says not to contact them." });
      else if (st.every((x) => x === "Done" || x === "Closed")) await call("outreach_event", { p_id: e.id, p_event: "cancelled", p_note: "Already finished in the sheet." });
    }
    sheetRead = true;
  } catch (e) {
    problems.push("Couldn't read the Google Sheet, so nothing was sent: " + msg(e));
  }

  // 3. Send. The database decides how many, and when.
  let sent = 0;
  if (sheetRead) {
    const batch = await call("outreach_claim", { p_max: PER_RUN, p_followups: repliesChecked }) as Outgoing[];
    let mailboxDown = "";
    for (const e of batch) {
      if (mailboxDown) { await call("outreach_result", { p_id: e.id, p_result: "release", p_error: mailboxDown }); continue; }
      const id = newMessageId();
      let result: [string, string | null] = ["sent", null];
      try {
        await smtp().sendMail(compose(e, id));
        sent++;
      } catch (x) {
        result = sendFailure(x);
        if (result[0] === "release") { mailboxDown = result[1] ?? ""; problems.push(mailboxDown); }
      }
      await call("outreach_result", { p_id: e.id, p_result: result[0], p_message_id: result[0] === "sent" ? id : null, p_error: result[1] });
    }
  }

  // 4. Write what happened to the sheet's Log.
  if (sheetRead) {
    try {
      const { data: rows, error } = await admin.from("outreach_sheet_log").select("id,contact_id,outcome,note,done_by,happened_at").is("synced_at", null).order("id").limit(200);
      if (error) throw new Error(error.message);
      if (rows?.length) {
        await sheet({ action: "log", rows });
        await admin.from("outreach_sheet_log").update({ synced_at: new Date().toISOString() }).in("id", rows.map((r: { id: number }) => r.id));
      }
    } catch (e) {
      problems.push("Couldn't write to the sheet's Log yet: " + msg(e));
    }
  }
  await call("outreach_note_run", { p_error: problems.join(" ") || null, p_replies_checked: repliesChecked });
  return { sent, problems };
}

// Did it go out? If that isn't certain, a person decides, not a retry.
function sendFailure(x: unknown): [string, string] {
  const e = x as { code?: string; command?: string; responseCode?: number; message?: string };
  if (e.code === "EAUTH") return ["release", "The mailbox refused the sign-in. Check OUTREACH_MAIL_USER and OUTREACH_MAIL_PASS."];
  if (e.code === "EDNS" || e.command === "CONN") return ["release", "Couldn't reach the mail server. It will try again."];
  // 4xx: the server is asking us to wait, often because of a sending limit.
  if (e.responseCode && e.responseCode < 500) return ["release", "The mail server asked us to wait: " + msg(x)];
  if (e.code === "EENVELOPE" && e.command === "RCPT TO") return ["bounced", msg(x)];
  if (e.responseCode) return ["failed", "The mail server refused it: " + msg(x)];
  return ["failed", "The connection dropped, so it may or may not have gone out. " + msg(x)];
}

// ---------------- Email ----------------
type Outgoing = {
  id: string; to: string; to_name: string; subject: string; body: string; followup: boolean;
  message_id: string | null; sender_name: string; optout_token: string | null;
};

// Plain text from a real mailbox, so replies come back to the team.
function compose(e: Omit<Outgoing, "id">, messageId: string) {
  const stop = e.optout_token ? `${SITE}/unsubscribe/?t=${e.optout_token}` : null;
  return {
    from: { name: `${e.sender_name}, land2grid`, address: MAIL.user },
    to: e.to, subject: e.followup ? `Re: ${e.subject}` : e.subject, messageId,
    text: e.body.trim() + (stop ? `\n\n--\nWeWork Manyata Tech Park, Bengaluru 560045, India\nIf you don't want emails from us, reply "stop" or use this link: ${stop}\n` : "\n"),
    ...(e.followup && e.message_id ? { inReplyTo: e.message_id, references: e.message_id } : {}),
    ...(stop ? { headers: { "List-Unsubscribe": `<mailto:${MAIL.user}?subject=unsubscribe>, <${stop}>` } } : {}),
  };
}
const newMessageId = () => `<${crypto.randomUUID()}@${MAIL.user.split("@")[1] ?? "land2grid.com"}>`;

function smtp() {
  if (!MAIL.user || !MAIL.pass) throw Object.assign(new Error("The mailbox isn't connected yet. Add OUTREACH_MAIL_USER and OUTREACH_MAIL_PASS."), { command: "CONN" });
  return nodemailer.createTransport({
    host: MAIL.smtp, port: MAIL.smtpPort, secure: true, auth: { user: MAIL.user, pass: MAIL.pass },
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000,
  });
}

// ---------------- Google Sheet ----------------
async function sheet(payload: Record<string, unknown>) {
  const url = env("OUTREACH_SHEET_URL");
  if (!url) throw new Error("The Google Sheet isn't connected yet. Add OUTREACH_SHEET_URL and OUTREACH_SHEET_SECRET.");
  const r = await fetch(url, {
    method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(40000),
    body: JSON.stringify({ secret: env("OUTREACH_SHEET_SECRET"), ...payload }),
  });
  let out: { ok?: boolean; error?: string } & Partial<Sheet>;
  try { out = JSON.parse(await r.text()); } catch { throw new Error("The Google Sheet script didn't answer. Check that it is deployed for \"Anyone\"."); }
  if (!out.ok) throw new Error("The Google Sheet script said: " + (out.error ?? "no reason given"));
  return out;
}
async function readSheet(): Promise<Sheet> {
  const s = await sheet({ action: "read" }) as unknown as Sheet;
  const ok = /^[^@\s,;<>"]+@[^@\s,;<>"]+\.[^@\s,;<>"]+$/;
  s.people.forEach((p: Person) => { const e = p.email.trim().toLowerCase(); p.email = ok.test(e) ? e : ""; });
  return s;
}

async function check() {
  const attempt = async (f: () => Promise<unknown>) => { try { await f(); return { ok: true }; } catch (e) { return { ok: false, error: msg(e) }; } };
  const needMail = () => { if (!MAIL.user || !MAIL.pass) throw new Error("Not connected yet."); };
  return {
    from: MAIL.user || null,
    send: await attempt(async () => { needMail(); await smtp().verify(); }),
    replies: await attempt(async () => { needMail(); await readInbox({ host: MAIL.imap, port: MAIL.imapPort, user: MAIL.user, pass: MAIL.pass }, new Date(), () => false); }),
    sheet: await attempt(readSheet),
    claude: env("ANTHROPIC_API_KEY") ? { ok: true } : { ok: false, error: "Not connected. Templates still work." },
    schedule: env("OUTREACH_SECRET") ? { ok: true } : { ok: false, error: "OUTREACH_SECRET isn't set." },
  };
}

// ---------------- Helpers ----------------
function msg(e: unknown) { return (e instanceof Error ? e.message : String(e)).slice(0, 250); }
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
  } catch { return null; }
}

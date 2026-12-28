// Edge Function: auction-receipts
//
// Sends the reverse auction's waiting emails (auction.mail, see
// supabase/migrations/20270101_auction_safeguards.sql):
//   bid        a price went in, with its time and fingerprint. Never the
//              price: opening prices are hidden even from us, and our email
//              provider keeps copies of what we send.
//   code       the six digits that let someone into the bidding room.
//   statement  after the close, every price that bidder sent.
//
// The auction page calls it after a bid and at the close, with the person's
// own session. It takes no input and returns only a count, so it doesn't
// matter who calls it: the database decides what is waiting and for whom.
//
// Secrets: RESEND_API_KEY, and optional AUCTION_FROM and SITE_URL.
// Deploy with JWT checking on (the default).

import { createClient } from "npm:@supabase/supabase-js@2";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info, x-supabase-api-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const PHONE = "+91 89203 39597";

type Entry = { at: string; what: "opening" | "bid"; paise?: number; fingerprint: string };
export type Mail = { ids: number[]; kind: "bid" | "statement" | "code"; code?: string; email: string; name: string | null; auction: string; need: { units?: number; state?: string }; entries: Entry[] };

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const when = (d: string) => new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" }) + " IST";

export function write(m: Mail, site: string) {
  const what = `${m.need.units ?? ""} lakh units a month, ${m.need.state ?? ""}`, link = `${site}/auction/?a=${m.auction}`, one = m.entries.length === 1;
  const kind = (e: Entry) => (e.what === "opening" ? "Opening price" : "Bid");
  const subject = m.kind === "statement" ? "Your prices in the reverse auction" : one ? `We have your ${m.entries[0].what === "opening" ? "opening price" : "bid"}` : `We have your ${m.entries.length} bids`;
  const intro = m.kind === "statement"
    ? `The auction for ${what} has closed. These are all the prices you sent. The last one is your firm offer.`
    : `You confirmed ${one ? "a price" : `${m.entries.length} prices`} in the auction for ${what}. We leave the amount out of this email to keep it secret. Log in to see it.`;
  const wrong = m.kind === "statement" ? `If anything here looks wrong, reply to this email or call ${PHONE}.` : `If you didn't do this, call us now on ${PHONE} and change your password.`;
  const line = (e: Entry) => `${kind(e)}${e.paise ? ` of ₹${(e.paise / 100).toFixed(2)} a unit` : ""}, ${when(e.at)}`;
  const text = `${m.name ? `Hello ${m.name},\n\n` : ""}${intro}\n\n${m.entries.map((e) => `- ${line(e)}\n  Fingerprint ${e.fingerprint}`).join("\n")}\n\nKeep this email. The fingerprint proves what you sent and when.\n\n${wrong}\n\nOpen the auction on a laptop: ${link}\n`;
  const F = "Archivo,Helvetica,Arial,sans-serif";
  if (m.kind === "code") {
    const s = `${m.code} is your code for the bidding room`, a = `land2grid has let you in to the auction for ${what}. Enter this code on the page you have open.`, b = `It works for 10 minutes. Nobody from land2grid will ever ask you for it. If you didn't ask to join, call us now on ${PHONE}.`;
    return { subject: s, text: `${m.name ? `Hello ${m.name},\n\n` : ""}${a}\n\n${m.code}\n\n${b}\n`, html: page(s, `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">Your code for the bidding room</h1><p style="margin:0 0 18px;">${esc(a)}</p><p style="margin:0 0 18px;padding:18px;background:#f3f5f7;text-align:center;font-size:36px;font-weight:700;letter-spacing:8px;">${esc(m.code)}</p><p style="margin:0;color:#5a6878;">${esc(b)}</p>`, site, F) };
  }
  const html = page(subject, `<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;">${esc(subject)}</h1>${m.name ? `<p style="margin:0 0 10px;">Hello ${esc(m.name)},</p>` : ""}<p style="margin:0 0 18px;">${esc(intro)}</p>
${m.entries.map((e) => `<div style="border-top:1px solid #dde2e8;padding:12px 0;"><strong>${esc(line(e))}</strong><br><span style="font-size:12px;color:#5a6878;word-break:break-all;">Fingerprint ${esc(e.fingerprint)}</span></div>`).join("")}
<p style="margin:16px 0;">Keep this email. The fingerprint proves what you sent and when.</p><p style="margin:0 0 22px;"><strong>${esc(wrong)}</strong></p>
<a href="${esc(link)}" style="display:inline-block;background:#fbbf24;color:#17130a;font-weight:600;padding:12px 22px;border-radius:4px;text-decoration:none;">Open the auction</a><p style="margin:10px 0 0;font-size:13px;color:#5a6878;">It opens on a laptop or desktop computer only.</p>`, site, F);
  return { subject, text, html };
}

function page(title: string, body: string, site: string, F: string) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="margin:0;background:#f3f4f1;font-family:${F};color:#17212e;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 16px;"><table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;background:#ffffff;">
<tr><td style="background:#18202b;padding:20px 32px;border-bottom:3px solid #fbbf24;"><img src="${site}/assets/brand/land2grid-logo_dark.png" width="140" alt="land2grid" style="display:block;border:0;"></td></tr>
<tr><td style="padding:30px 32px;font-size:15px;line-height:1.6;">${body}</td></tr></table></td></tr></table></body></html>`;
}

async function handle(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const env = (k: string) => Deno.env.get(k) ?? "", KEY = env("RESEND_API_KEY");
  if (!KEY) return json({ error: "RESEND_API_KEY isn't set." }, 500);
  const url = env("SUPABASE_URL"), db = createClient(url, secret() || env("SUPABASE_SERVICE_ROLE_KEY"));

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  const { data: u } = await db.auth.getUser(token);
  if (!u?.user) return json({ error: "Not signed in." }, 401);

  const { data, error } = await db.rpc("mail_auction_take");
  if (error) return json({ error: "Couldn't read the waiting emails." }, 500);
  const site = (env("SITE_URL") || "https://land2grid.com").replace(/\/$/, "");
  let sent = 0;
  for (const m of (data ?? []) as Mail[]) {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      // The same emails taken twice are still sent once.
      headers: { Authorization: `Bearer ${KEY}`, "Content-Type": "application/json", "Idempotency-Key": `auction-${m.kind}-${m.ids[0]}-${m.ids.length}` },
      body: JSON.stringify({ from: env("AUCTION_FROM") || "land2grid auctions <auctions@land2grid.com>", reply_to: "contact@land2grid.com", to: [m.email], ...write(m, site) }),
    }).catch(() => null);
    // Anything that fails is picked up again five minutes later.
    if (r?.ok) { await db.rpc("mail_auction_done", { p_ids: m.ids }); sent++; } else console.error("email not sent", r?.status);
  }
  return json({ sent });
}

function secret(): string {
  try { const p = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); return p.default ?? Object.values(p)[0] ?? ""; } catch { return ""; }
}

if (typeof Deno !== "undefined") Deno.serve(handle);

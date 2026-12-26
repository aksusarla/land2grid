// Reading the outreach mailbox: just enough IMAP to see who replied and
// which emails bounced. It opens the inbox read-only and changes nothing.

export type Incoming = {
  from: string; subject: string; refs: string; auto: boolean;
  text: string; // start of the message, read only for bounces and possible replies
};

export type Watched = { id: string; to: string; messageId: string; sentAt: string };
export type Outcome = { id: string; event: "replied" | "bounced" | "opted_out"; note: string };

const enc = new TextEncoder();
const latin = new TextDecoder("latin1");

class Imap {
  private buf = new Uint8Array(0);
  private n = 0;
  constructor(private conn: Deno.Conn) {}

  private async more() {
    const chunk = new Uint8Array(32768);
    const got = await this.conn.read(chunk);
    if (got === null) throw new Error("The mailbox closed the connection.");
    const next = new Uint8Array(this.buf.length + got);
    next.set(this.buf);
    next.set(chunk.subarray(0, got), this.buf.length);
    this.buf = next;
  }
  private async take(len: number) {
    while (this.buf.length < len) await this.more();
    const out = this.buf.slice(0, len);
    this.buf = this.buf.slice(len);
    return latin.decode(out);
  }
  private async line() {
    let from = 0;
    for (;;) {
      const i = this.buf.indexOf(10, from);
      if (i !== -1) return await this.take(i + 1);
      from = this.buf.length;
      await this.more();
    }
  }
  // One response, with any {n} literals pulled out into `parts`.
  private async response() {
    let text = "";
    const parts: string[] = [];
    for (;;) {
      const l = await this.line();
      const m = l.match(/\{(\d+)\}\r?\n$/);
      text += l;
      if (!m) return { text, parts };
      parts.push(await this.take(Number(m[1])));
    }
  }
  async hello() { await this.response(); }
  async cmd(c: string) {
    const tag = "a" + ++this.n;
    await writeAll(this.conn, enc.encode(`${tag} ${c}\r\n`));
    const out: Array<{ text: string; parts: string[] }> = [];
    for (;;) {
      const r = await this.response();
      if (r.text.startsWith(tag + " ")) {
        // The server's reply can repeat the command, so never pass on a login line.
        if (!/^\S+ OK/i.test(r.text)) throw new Error(c.startsWith("LOGIN") ? "The mailbox refused the sign-in." : "The mailbox refused a request.");
        return out;
      }
      out.push(r);
    }
  }
}

async function writeAll(conn: Deno.Conn, data: Uint8Array) {
  let at = 0;
  while (at < data.length) at += await conn.write(data.subarray(at));
}

const quoted = (s: string) => '"' + s.replace(/[\r\n]/g, "").replace(/[\\"]/g, "\\$&") + '"';
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const imapDate = (d: Date) => `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]}-${d.getUTCFullYear()}`;

export type Account = { host: string; port: number; user: string; pass: string };

export async function readInbox(a: Account, since: Date, wantsText: (m: Incoming) => boolean): Promise<Incoming[]> {
  const conn = await Deno.connectTls({ hostname: a.host, port: a.port });
  const timer = setTimeout(() => { try { conn.close(); } catch { /* already closed */ } }, 45000);
  try {
    const box = new Imap(conn);
    await box.hello();
    await box.cmd(`LOGIN ${quoted(a.user)} ${quoted(a.pass)}`);
    await box.cmd("EXAMINE INBOX"); // read-only
    const found = await box.cmd(`UID SEARCH SINCE ${imapDate(since)}`);
    const uids = found.flatMap((r) => (r.text.match(/^\* SEARCH(.*)/i)?.[1] ?? "").trim().split(/\s+/).filter(Boolean)).map(Number);
    const mail: Incoming[] = [];
    for (let i = 0; i < uids.length; i += 200) {
      const rows = await box.cmd(`UID FETCH ${uids.slice(i, i + 200).join(",")} (UID BODY.PEEK[HEADER.FIELDS (FROM SUBJECT IN-REPLY-TO REFERENCES AUTO-SUBMITTED)])`);
      for (const r of rows) {
        const uid = r.text.match(/UID (\d+)/i)?.[1];
        if (!uid || !r.parts.length) continue;
        const m = parseHeaders(r.parts[0]);
        if (wantsText(m)) {
          const t = await box.cmd(`UID FETCH ${uid} (BODY.PEEK[TEXT]<0.30000>)`);
          m.text = t.flatMap((x) => x.parts).join("");
        }
        mail.push(m);
      }
    }
    try { await box.cmd("LOGOUT"); } catch { /* some servers hang up first */ }
    return mail;
  } finally {
    clearTimeout(timer);
    try { conn.close(); } catch { /* already closed */ }
  }
}

export function parseHeaders(raw: string): Incoming {
  const h: Record<string, string> = {};
  raw.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/).forEach((l) => {
    const i = l.indexOf(":");
    if (i > 0) h[l.slice(0, i).toLowerCase()] = l.slice(i + 1).trim();
  });
  const from = (h.from ?? "").match(/<([^<>\s]+@[^<>\s]+)>\s*$/)?.[1] ?? (h.from ?? "").match(/[^\s<>"]+@[^\s<>"]+/)?.[0] ?? "";
  return {
    from: from.toLowerCase(), subject: h.subject ?? "", refs: `${h["in-reply-to"] ?? ""} ${h.references ?? ""}`,
    auto: !!h["auto-submitted"] && !/^no\b/i.test(h["auto-submitted"]), text: "",
  };
}

export function isBounceSender(m: Incoming) {
  return /^(mailer-daemon|postmaster)@/.test(m.from);
}

// Matches what came in to what we sent. A reply can come from another
// address than the one we wrote to, so the thread is checked first.
export function match(mail: Incoming[], watched: Watched[]): Outcome[] {
  const out = new Map<string, Outcome>();
  for (const m of mail) {
    if (isBounceSender(m)) {
      // "Still trying" notices are not failures.
      const failed = /^\s*Action:\s*failed/im.test(m.text) ||
        (/undeliver|failure|failed|returned/i.test(m.subject) && !/^\s*Action:\s*delayed/im.test(m.text) && !/delay/i.test(m.subject));
      if (!failed) continue;
      const text = m.text.toLowerCase();
      for (const w of watched) {
        if ((w.messageId && (m.refs.includes(w.messageId) || m.text.includes(w.messageId))) || hasAddress(text, w.to)) {
          out.set(w.id, { id: w.id, event: "bounced", note: "The address did not accept the email." });
        }
      }
      continue;
    }
    if (m.auto) continue; // out-of-office replies
    const w = watched.find((x) => x.messageId && m.refs.includes(x.messageId)) ?? watched.find((x) => x.to === m.from);
    if (!w || out.get(w.id)?.event === "opted_out") continue;
    const stop = /^\s*(stop|unsubscribe|remove me|do not (contact|email))\b/im.test(firstWords(m.text)) || /^\s*(unsubscribe|stop)\s*$/i.test(m.subject);
    out.set(w.id, stop
      ? { id: w.id, event: "opted_out", note: "Asked to stop by reply." }
      : { id: w.id, event: "replied", note: m.from === w.to ? "" : `Reply came from ${m.from}` });
  }
  return [...out.values()];
}

function hasAddress(text: string, a: string) {
  const i = text.indexOf(a);
  return i !== -1 && !/[a-z0-9._+-]/.test(text[i - 1] ?? " ") && !/[a-z0-9-]/.test(text[i + a.length] ?? " ");
}

// What they typed, without the email they quoted under it.
function firstWords(text: string) {
  const plain = text.split(/content-type:\s*text\/plain/i)[1] ?? text;
  const body = plain === text ? text : plain.replace(/^[\s\S]*?\r?\n\r?\n/, "");
  return body.split(/\r?\n/).filter((l) => l.trim() && !l.startsWith(">")).slice(0, 2).join("\n");
}

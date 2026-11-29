import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { refuseWhileViewing } from "@/lib/view-as";
import { DRIVE_ALLOWED_DOMAIN, driveConfig } from "@/lib/google-drive";

/**
 * Sending e-mail through Gmail, as a company mailbox. An officer connects the
 * mailbox once (plain OAuth 2.0, the same Google client the Drive connection
 * uses); its refresh token is kept in self_audit_email_connection (service role
 * only). The scope is gmail.send: the site can send mail as that mailbox and
 * nothing else - it cannot read anything in it. Every attempt is written to
 * self_audit_email_log.
 */

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const SEND_URL = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";

export const MAIL_SCOPE = "https://www.googleapis.com/auth/gmail.send";
/** Shown as the sender's name; the address is the connected mailbox. */
export const MAIL_FROM_NAME = "Warranty Department - Jiad Motors";

export class MailError extends Error {}

/** `scope`: sending (the e-mail sender) by default; the Warranty Invoicing reader asks for read-only instead. */
export function buildMailAuthUrl(redirectUri: string, state: string, scope: string = MAIL_SCOPE): string {
  const cfg = driveConfig();
  if (!cfg) throw new MailError("Google sign-in is not configured.");
  const params = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: `openid email ${scope}`, // openid + email only to learn which mailbox signed in
    access_type: "offline",
    prompt: "select_account consent", // always show the account chooser: the sender can be a different mailbox from the one signed in
    hd: DRIVE_ALLOWED_DOMAIN,
    state,
  });
  return `${AUTH_URL}?${params.toString()}`;
}

type TokenResponse = { access_token?: string; refresh_token?: string; expires_in?: number; scope?: string; id_token?: string; error?: string; error_description?: string };

async function tokenRequest(body: Record<string, string>): Promise<TokenResponse & { access_token: string }> {
  const cfg = driveConfig();
  if (!cfg) throw new MailError("Google sign-in is not configured.");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...body }),
    cache: "no-store",
  });
  const json = (await res.json().catch(() => ({}))) as TokenResponse;
  // Google sends the code "invalid_grant" with its own wording beside it; the callers check for the code.
  const expired = json.error === "invalid_grant" && body.grant_type === "refresh_token";
  if (!res.ok || !json.access_token) throw new MailError((expired ? "invalid_grant" : json.error_description ?? json.error) ?? `Google rejected the request (${res.status}).`);
  return json as TokenResponse & { access_token: string };
}

/** Trades the sign-in code for the mailbox's address and a lasting refresh token. */
export async function exchangeMailCode(code: string, redirectUri: string): Promise<{ refreshToken: string | null; email: string; canSend: boolean; scopes: string[] }> {
  const t = await tokenRequest({ code, redirect_uri: redirectUri, grant_type: "authorization_code" });
  // The id_token came straight from Google's token endpoint over TLS, so its payload can be read without checking a signature.
  let email = "";
  try {
    const payload = JSON.parse(Buffer.from((t.id_token ?? "").split(".")[1] ?? "", "base64url").toString("utf8")) as { email?: string; email_verified?: boolean };
    if (payload.email_verified !== false) email = (payload.email ?? "").toLowerCase();
  } catch {
    // email stays empty and the caller reports it
  }
  const scopes = (t.scope ?? "").split(" ");
  return { refreshToken: t.refresh_token ?? null, email, canSend: scopes.includes(MAIL_SCOPE), scopes };
}

/** A short-lived access token from a stored refresh token (any of the portal's Google connections). */
export async function refreshGoogleAccessToken(refreshToken: string): Promise<{ token: string; expiresIn: number }> {
  const t = await tokenRequest({ refresh_token: refreshToken, grant_type: "refresh_token" });
  return { token: t.access_token, expiresIn: t.expires_in ?? 3600 };
}

export type MailConnection = { accountEmail: string; connectedAt: string };

export async function getMailStatus(): Promise<MailConnection | null> {
  const { data } = await createAdminClient().from("self_audit_email_connection").select("account_email, connected_at").eq("id", 1).maybeSingle();
  return data ? { accountEmail: data.account_email, connectedAt: data.connected_at } : null;
}

export async function saveMailConnection(input: { refreshToken: string; accountEmail: string; connectedBy: string }) {
  const { error } = await createAdminClient().from("self_audit_email_connection").upsert({
    id: 1,
    refresh_token: input.refreshToken,
    account_email: input.accountEmail,
    connected_by: input.connectedBy,
    connected_at: new Date().toISOString(),
  });
  if (error) throw new MailError(`Could not save the connection: ${error.message}`);
  cached = null;
}

let cached: { token: string; expiresAt: number } | null = null;

async function accessToken(): Promise<{ token: string; from: string }> {
  const { data } = await createAdminClient().from("self_audit_email_connection").select("refresh_token, account_email").eq("id", 1).maybeSingle();
  if (!data) throw new MailError("The e-mail sender is not connected yet.");
  if (cached && cached.expiresAt > Date.now() + 60_000) return { token: cached.token, from: data.account_email };
  try {
    const t = await tokenRequest({ refresh_token: data.refresh_token, grant_type: "refresh_token" });
    cached = { token: t.access_token, expiresAt: Date.now() + (t.expires_in ?? 3600) * 1000 };
    return { token: t.access_token, from: data.account_email };
  } catch (e) {
    cached = null;
    throw new MailError(
      e instanceof MailError && e.message === "invalid_grant"
        ? "The e-mail connection has expired - an officer needs to reconnect it."
        : "Could not reach Google - please try again."
    );
  }
}

// ---- building the message ---------------------------------------------------------------

const EMAIL = /^[^\s@<>",;]+@[^\s@<>",;]+\.[^\s@<>",;]+$/;
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();
/** RFC 2047 encoded-word so a subject (or a name) with any characters, Arabic included, survives. */
const encodeWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s, "utf8").toString("base64")}?=`);
const wrap76 = (b64: string) => b64.replace(/(.{76})/g, "$1\r\n");

function buildMime(input: {
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
  messageId: string;
  inReplyTo?: string;
  attachments?: MailAttachment[];
}): string {
  const boundary = `b${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const inline = (input.attachments ?? []).filter((a) => a.cid);
  const files = (input.attachments ?? []).filter((a) => !a.cid);
  const mixed = files.length ? `m${boundary}` : null;
  const related = inline.length ? `r${boundary}` : null;
  const lines = [
    `From: ${encodeWord(MAIL_FROM_NAME)} <${input.from}>`,
    input.to.length ? `To: ${input.to.join(", ")}` : null,
    input.cc.length ? `Cc: ${input.cc.join(", ")}` : null,
    input.bcc.length ? `Bcc: ${input.bcc.join(", ")}` : null,
    input.replyTo ? `Reply-To: ${input.replyTo}` : null,
    `Subject: ${encodeWord(oneLine(input.subject))}`,
    `Message-ID: ${input.messageId}`,
    input.inReplyTo ? `In-Reply-To: ${input.inReplyTo}` : null,
    input.inReplyTo ? `References: ${input.inReplyTo}` : null,
    "MIME-Version: 1.0",
    mixed
      ? `Content-Type: multipart/mixed; boundary="${mixed}"`
      : related
        ? `Content-Type: multipart/related; boundary="${related}"`
        : `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ].filter((l): l is string => l !== null);

  const part = (type: string, body: string) =>
    `--${boundary}\r\nContent-Type: ${type}; charset="UTF-8"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(Buffer.from(body, "utf8").toString("base64"))}\r\n`;
  const alternative = `${part("text/plain", input.text)}${input.html ? part("text/html", input.html) : ""}--${boundary}--`;
  // Pictures shown inside the HTML (cid): the text/HTML pair and the pictures are one multipart/related.
  const picture = (a: MailAttachment) =>
    `--${related}\r\nContent-Type: ${a.mimeType}; name="${encodeWord(a.filename)}"\r\nContent-ID: <${a.cid}>\r\nContent-Disposition: inline; filename="${encodeWord(a.filename)}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(a.data.toString("base64"))}\r\n`;
  const body = related
    ? `--${related}\r\nContent-Type: multipart/alternative; boundary="${boundary}"\r\n\r\n${alternative}\r\n${inline.map(picture).join("")}--${related}--`
    : alternative;
  const bodyType = related ? `multipart/related; boundary="${related}"` : `multipart/alternative; boundary="${boundary}"`;
  if (!mixed) return `${lines.join("\r\n")}\r\n\r\n${body}`;

  // With attachments: the text/HTML (with its pictures) is the first part of a multipart/mixed message.
  const file = (a: MailAttachment) =>
    `--${mixed}\r\nContent-Type: ${a.mimeType}; name="${encodeWord(a.filename)}"\r\nContent-Disposition: attachment; filename="${encodeWord(a.filename)}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${wrap76(a.data.toString("base64"))}\r\n`;
  return `${lines.join("\r\n")}\r\n\r\n--${mixed}\r\nContent-Type: ${bodyType}\r\n\r\n${body}\r\n${files.map(file).join("")}--${mixed}--`;
}

/** A file sent with the mail; with `cid` it is a picture shown inside the HTML (`<img src="cid:...">`), not an attachment. */
export type MailAttachment = { filename: string; mimeType: string; data: Buffer; cid?: string };

export type SendMailInput = {
  kind: string; // e.g. "test", "self-audit-ready" - what the log files it under
  to?: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  html?: string;
  sentBy?: string | null;
  /** An e-mail with this key that was already sent is never sent again (returns skipped). */
  dedupeKey?: string;
  attachments?: MailAttachment[];
  /** Send as a reply in an earlier mail's thread. */
  reply?: { threadId: string; messageId: string };
};

export type SendMailResult =
  | { ok: true; id: string; threadId: string | null; messageId: string; skipped?: false }
  | { ok: true; skipped: true }
  | { ok: false; error: string };

/** What an earlier mail with this dedupe key looked like when it went out - for sending a reply into its thread. */
export async function findSentMail(dedupeKey: string): Promise<{ threadId: string; messageId: string; subject: string } | null> {
  const { data } = await createAdminClient()
    .from("self_audit_email_log")
    .select("thread_id, rfc_message_id, subject")
    .eq("dedupe_key", dedupeKey)
    .eq("status", "sent")
    .maybeSingle();
  return data?.thread_id && data.rfc_message_id ? { threadId: data.thread_id, messageId: data.rfc_message_id, subject: data.subject } : null;
}

/** Sends one e-mail and logs the attempt. Never throws: the result says what happened. */
export async function sendMail(input: SendMailInput): Promise<SendMailResult> {
  const clean = (list: string[] | undefined) => [...new Set((list ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const to = clean(input.to);
  // Someone already in To is not repeated in Cc, and Cc/Bcc do not repeat each other.
  const cc = clean(input.cc).filter((e) => !to.includes(e));
  const bcc = clean(input.bcc).filter((e) => !to.includes(e) && !cc.includes(e));
  const recipients = [...to, ...cc, ...bcc];
  const log = async (status: "sent" | "failed", extra: { error?: string; id?: string; threadId?: string | null; messageId?: string }) => {
    await createAdminClient()
      .from("self_audit_email_log")
      .insert({
        kind: input.kind,
        recipients,
        subject: oneLine(input.subject),
        status,
        error: extra.error ?? null,
        gmail_message_id: extra.id ?? null,
        thread_id: extra.threadId ?? null,
        rfc_message_id: extra.messageId ?? null,
        dedupe_key: status === "sent" ? (input.dedupeKey ?? null) : null,
        sent_by: input.sentBy ?? null,
      });
  };

  try {
    if (input.dedupeKey) {
      const { data: already } = await createAdminClient().from("self_audit_email_log").select("id").eq("dedupe_key", input.dedupeKey).eq("status", "sent").maybeSingle();
      if (already) return { ok: true, skipped: true };
    }
    if (recipients.length === 0) throw new MailError("There is nobody to send this to.");
    const bad = recipients.find((e) => !EMAIL.test(e));
    if (bad) throw new MailError(`"${bad}" is not a valid e-mail address.`);

    const { token, from } = await accessToken();
    const messageId = `<${randomUUID()}@${from.split("@")[1]}>`;
    const raw = Buffer.from(
      buildMime({
        from,
        to: to.length ? to : [from],
        cc,
        bcc,
        subject: input.subject,
        text: input.text,
        html: input.html,
        messageId,
        inReplyTo: input.reply?.messageId,
        attachments: input.attachments,
      })
    ).toString("base64url");
    await refuseWhileViewing();
    const res = await fetch(SEND_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ raw, ...(input.reply ? { threadId: input.reply.threadId } : {}) }),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; threadId?: string; error?: { message?: string } };
    if (!res.ok || !json.id) throw new MailError(`Gmail refused the message (${res.status}): ${json.error?.message ?? "no details"}`);
    await log("sent", { id: json.id, threadId: json.threadId ?? null, messageId });
    return { ok: true, id: json.id, threadId: json.threadId ?? null, messageId };
  } catch (e) {
    const error = e instanceof Error ? e.message : "The e-mail could not be sent.";
    console.error(`E-mail "${input.kind}" failed:`, error);
    await log("failed", { error }).catch(() => undefined);
    return { ok: false, error };
  }
}

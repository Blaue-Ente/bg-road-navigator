/**
 * Sends one e-mail through Resend (https://resend.com/docs/api-reference/emails/send-email).
 * The key stays on the server (`RESEND_API_KEY`); without it nothing is sent
 * and the caller gets `{ ok: false, skipped: true }`, so sign-up and password
 * reset still work on a server that has no mail set up.
 */
import { operatorDetails } from "@/lib/legal/operator";

export interface OutgoingEmail {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Extra headers, e.g. List-Unsubscribe for announcements. */
  headers?: Record<string, string>;
  /** Resend tags (letters, digits, `_` and `-` only) for its dashboard. */
  tags?: { name: string; value: string }[];
}

export type SendResult =
  | { ok: true; id: string | null }
  | { ok: false; skipped: true; reason: string }
  | { ok: false; skipped?: false; error: string; status?: number };

type Env = Record<string, string | undefined>;

/**
 * A monitored mailbox reads better to spam filters than "noreply", and it matches
 * the Reply-To address (OPERATOR_EMAIL). RESEND_FROM overrides it.
 */
export const DEFAULT_FROM = "Priberi.me <kontakt@priberi.me>";

export function emailConfigured(env: Env = process.env): boolean {
  return Boolean(env.RESEND_API_KEY?.trim());
}

export function senderAddress(env: Env = process.env): string {
  return env.RESEND_FROM?.trim() || DEFAULT_FROM;
}

/** Replies go to the operator's contact address when it is set. */
export function replyToAddress(env: Env = process.env): string | null {
  return operatorDetails(env).email;
}

export async function sendEmail(
  mail: OutgoingEmail,
  env: Env = process.env,
  fetcher: typeof fetch = fetch
): Promise<SendResult> {
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return { ok: false, skipped: true, reason: "RESEND_API_KEY not set" };
  const replyTo = replyToAddress(env);
  const body: Record<string, unknown> = {
    from: senderAddress(env),
    to: [mail.to],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
  };
  if (replyTo) body.reply_to = replyTo;
  if (mail.headers) body.headers = mail.headers;
  if (mail.tags?.length) body.tags = mail.tags;
  try {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        // Resend's edge refuses some default user agents.
        "User-Agent": "priberi-me/1.0 (https://priberi.me)",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
    const payload = (await response.json().catch(() => null)) as
      | { id?: string; message?: string }
      | null;
    if (!response.ok) {
      return {
        ok: false,
        status: response.status,
        error: (payload?.message ?? `HTTP ${response.status}`).slice(0, 300),
      };
    }
    return { ok: true, id: payload?.id ?? null };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message.slice(0, 300) : "send failed" };
  }
}

/** Resend sends at most 100 e-mails in one batch request. */
export const BATCH_SIZE = 100;

/**
 * Sends up to BATCH_SIZE e-mails in one request (https://resend.com/docs/api-reference/emails/send-batch-emails).
 * The batch succeeds or fails as a whole, so every result is the same kind.
 */
export async function sendEmailBatch(
  mails: OutgoingEmail[],
  env: Env = process.env,
  fetcher: typeof fetch = fetch
): Promise<SendResult[]> {
  if (mails.length > BATCH_SIZE) throw new Error(`at most ${BATCH_SIZE} e-mails per batch`);
  const key = env.RESEND_API_KEY?.trim();
  if (!key) return mails.map(() => ({ ok: false, skipped: true, reason: "RESEND_API_KEY not set" }));
  const from = senderAddress(env);
  const replyTo = replyToAddress(env);
  const body = mails.map((mail) => ({
    from,
    to: [mail.to],
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    ...(replyTo ? { reply_to: replyTo } : {}),
    ...(mail.headers ? { headers: mail.headers } : {}),
  }));
  try {
    const response = await fetcher("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "User-Agent": "priberi-me/1.0 (https://priberi.me)",
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const payload = (await response.json().catch(() => null)) as
      | { data?: { id?: string }[]; message?: string }
      | null;
    if (!response.ok) {
      const error = (payload?.message ?? `HTTP ${response.status}`).slice(0, 300);
      return mails.map(() => ({ ok: false, status: response.status, error }));
    }
    return mails.map((_, index) => ({ ok: true, id: payload?.data?.[index]?.id ?? null }));
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 300) : "send failed";
    return mails.map(() => ({ ok: false, error: message }));
  }
}

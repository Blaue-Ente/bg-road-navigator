/**
 * One-click unsubscribe links for announcements. The token is an HMAC of the
 * user id with the auth secret, so a link works only for its own reader and
 * needs no sign-in (RFC 8058 List-Unsubscribe-Post as well as a plain GET).
 */
import { createHmac, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

function secret(env: Env): string {
  const value = env.BETTER_AUTH_SECRET?.trim();
  if (!value) throw new Error("BETTER_AUTH_SECRET is not set");
  return value;
}

export function unsubscribeToken(userId: string, env: Env = process.env): string {
  return createHmac("sha256", secret(env)).update(`unsubscribe:${userId}`).digest("base64url").slice(0, 32);
}

export function verifyUnsubscribeToken(userId: string, token: string, env: Env = process.env): boolean {
  if (!userId || !token) return false;
  let expected: string;
  try {
    expected = unsubscribeToken(userId, env);
  } catch {
    return false;
  }
  const a = Buffer.from(expected);
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function unsubscribeUrl(siteUrl: string, userId: string, env: Env = process.env): string {
  const params = new URLSearchParams({ u: userId, t: unsubscribeToken(userId, env) });
  return `${siteUrl}/api/email/unsubscribe?${params.toString()}`;
}

/**
 * The account e-mails Better Auth asks for (lib/auth.ts). Each one is written
 * in the language of the browser that triggered it (the locale cookie on the
 * request), falls back to Bulgarian, and never throws: a mail failure must not
 * break sign-up or a password reset. A missing RESEND_API_KEY is logged once
 * per call and skipped.
 */
import { logEmail } from "@/lib/email/log";
import { sendEmail, type SendResult } from "@/lib/email/send";
import {
  passwordChangedMail,
  resetPasswordMail,
  verifyEmailMail,
  welcomeMail,
  type RenderedEmail,
} from "@/lib/email/templates";
import { requestLocale } from "@/lib/i18n/request-locale";
import type { Locale } from "@/lib/i18n/locale";
import { operatorDetails } from "@/lib/legal/operator";
import { resolveSiteUrl } from "@/lib/site/site-url";

export interface MailUser {
  id?: string;
  email: string;
  name?: string | null;
}

export type AccountMailKind = "verify" | "reset" | "changed" | "welcome";

function localeOf(request?: Request): Locale {
  return request ? requestLocale(request) : "bg";
}

async function deliver(kind: AccountMailKind, user: MailUser, mail: RenderedEmail): Promise<SendResult> {
  const result = await sendEmail({
    to: user.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    tags: [{ name: "kind", value: kind }],
  });
  if (!result.ok) {
    if (result.skipped) console.warn(`[email] ${kind} not sent: ${result.reason}`);
    else console.error(`[email] ${kind} failed: ${result.error}`);
  }
  await logEmail({ userId: user.id ?? null, email: user.email, kind }, result);
  return result;
}

export function sendVerificationMail(user: MailUser, url: string, request?: Request) {
  const mail = verifyEmailMail({ locale: localeOf(request), siteUrl: resolveSiteUrl(), name: user.name, url });
  return deliver("verify", user, mail);
}

export function sendResetMail(user: MailUser, url: string, request?: Request) {
  const mail = resetPasswordMail({ locale: localeOf(request), siteUrl: resolveSiteUrl(), name: user.name, url });
  return deliver("reset", user, mail);
}

export function sendPasswordChangedMail(user: MailUser, request?: Request) {
  const siteUrl = resolveSiteUrl();
  const contact = operatorDetails().email ?? siteUrl.replace(/^https?:\/\//, "");
  const mail = passwordChangedMail({ locale: localeOf(request), siteUrl, name: user.name, contact });
  return deliver("changed", user, mail);
}

export function sendWelcomeMail(user: MailUser, request?: Request) {
  const mail = welcomeMail({ locale: localeOf(request), siteUrl: resolveSiteUrl(), name: user.name });
  return deliver("welcome", user, mail);
}

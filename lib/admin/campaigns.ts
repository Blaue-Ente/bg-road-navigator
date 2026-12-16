/**
 * Announcements from /admin. "news" goes only to confirmed addresses whose
 * owner asked for news (profiles.email_news) and carries a one-click
 * unsubscribe link; "service" goes to every confirmed address and is meant for
 * important notices only (changed terms, an outage), which need no consent.
 * Sending runs after the response, 100 e-mails per Resend batch.
 */
import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { AdminUser } from "@/lib/admin/access";
import { getDb } from "@/lib/db";
import { emailCampaigns } from "@/lib/db/schema";
import { logEmail, logEmails, logRow, purgeOldEmailLog } from "@/lib/email/log";
import { BATCH_SIZE, sendEmail, sendEmailBatch, type OutgoingEmail } from "@/lib/email/send";
import { campaignMail } from "@/lib/email/templates";
import { unsubscribeUrl } from "@/lib/email/unsubscribe";
import { parseLocale, type Locale } from "@/lib/i18n/locale";
import { runAfterResponse } from "@/lib/server/background";
import { resolveSiteUrl } from "@/lib/site/site-url";

export const CampaignInput = z
  .object({
    subject: z.string().trim().min(3).max(150),
    body: z.string().trim().min(10).max(10_000),
    audience: z.enum(["news", "service"]),
    button_label: z.string().trim().max(60).optional().nullable(),
    button_url: z.string().trim().url().max(500).optional().nullable(),
  })
  .refine((v) => Boolean(v.button_label) === Boolean(v.button_url), {
    message: "button needs both a label and an address",
  })
  .refine((v) => !v.button_url || /^https:\/\//.test(v.button_url), {
    message: "button address must start with https://",
  });

export type CampaignInput = z.infer<typeof CampaignInput>;

export interface Recipient {
  id: string;
  email: string;
  name: string;
  locale: Locale;
}

/** Pause between batches: Resend allows a few requests a second. */
const BATCH_PAUSE_MS = 600;

export async function campaignRecipients(audience: "news" | "service"): Promise<Recipient[]> {
  const filter = audience === "news" ? sql`and p.email_news` : sql``;
  const result = await getDb().execute(sql`
    select u.id, u.email, u.name, p.locale
    from "user" u left join profiles p on p.user_id = u.id
    where u."emailVerified" ${filter}
    order by u."createdAt"`);
  return (result.rows as Record<string, unknown>[]).map((r) => ({
    id: String(r.id),
    email: String(r.email),
    name: String(r.name ?? ""),
    locale: parseLocale(typeof r.locale === "string" ? r.locale : undefined),
  }));
}

function buildMail(input: CampaignInput, reader: Recipient, siteUrl: string): OutgoingEmail {
  const unsubscribe = input.audience === "news" ? unsubscribeUrl(siteUrl, reader.id) : null;
  const mail = campaignMail({
    locale: reader.locale,
    siteUrl,
    name: reader.name,
    subject: input.subject,
    body: input.body,
    audience: input.audience,
    button: input.button_label && input.button_url ? { label: input.button_label, url: input.button_url } : null,
    unsubscribeUrl: unsubscribe,
  });
  return {
    to: reader.email,
    subject: mail.subject,
    html: mail.html,
    text: mail.text,
    headers: unsubscribe
      ? { "List-Unsubscribe": `<${unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }
      : undefined,
  };
}

/** A test copy to the admin only, logged as `test`. */
export async function sendTestCampaign(input: CampaignInput, admin: AdminUser, locale: Locale) {
  const reader: Recipient = { id: admin.id, email: admin.email, name: admin.name, locale };
  const mail = buildMail(input, reader, resolveSiteUrl());
  // No "[TEST]" prefix: spam filters at web.de/GMX treat such markers as bulk/test mail.
  // The copy only ever goes to the admin who pressed the test button.
  const result = await sendEmail(mail);
  await logEmail({ userId: admin.id, email: admin.email, kind: "test" }, result);
  return result;
}

export async function startCampaign(input: CampaignInput, admin: AdminUser) {
  const recipients = await campaignRecipients(input.audience);
  const [campaign] = await getDb()
    .insert(emailCampaigns)
    .values({
      subject: input.subject,
      body: input.body,
      buttonLabel: input.button_label || null,
      buttonUrl: input.button_url || null,
      audience: input.audience,
      recipientCount: recipients.length,
      status: recipients.length ? "sending" : "done",
      finishedAt: recipients.length ? null : new Date(),
      createdBy: admin.email,
    })
    .returning();
  if (recipients.length) {
    runAfterResponse(() => deliverCampaign(campaign!.id, input, recipients), "campaign");
  }
  return campaign!;
}

export async function deliverCampaign(
  campaignId: string,
  input: CampaignInput,
  recipients: Recipient[],
  pauseMs = BATCH_PAUSE_MS
): Promise<{ sent: number; failed: number }> {
  const db = getDb();
  const siteUrl = resolveSiteUrl();
  let sent = 0;
  let failed = 0;
  try {
    for (let start = 0; start < recipients.length; start += BATCH_SIZE) {
      const chunk = recipients.slice(start, start + BATCH_SIZE);
      const results = await sendEmailBatch(chunk.map((reader) => buildMail(input, reader, siteUrl)));
      results.forEach((result) => (result.ok ? sent++ : failed++));
      await logEmails(
        chunk.map((reader, i) =>
          logRow({ userId: reader.id, email: reader.email, kind: "campaign", campaignId }, results[i]!)
        )
      );
      await db.update(emailCampaigns).set({ sentCount: sent, failedCount: failed }).where(eq(emailCampaigns.id, campaignId));
      if (start + BATCH_SIZE < recipients.length && pauseMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, pauseMs));
      }
    }
    await db
      .update(emailCampaigns)
      .set({ status: sent === 0 && failed > 0 ? "failed" : "done", finishedAt: new Date() })
      .where(eq(emailCampaigns.id, campaignId));
  } catch (error) {
    await db
      .update(emailCampaigns)
      .set({
        status: "failed",
        sentCount: sent,
        failedCount: failed,
        error: error instanceof Error ? error.message.slice(0, 300) : "failed",
        finishedAt: new Date(),
      })
      .where(eq(emailCampaigns.id, campaignId));
  }
  await purgeOldEmailLog();
  return { sent, failed };
}

export async function listCampaigns(limit = 30) {
  return getDb().select().from(emailCampaigns).orderBy(desc(emailCampaigns.createdAt)).limit(limit);
}

export async function recipientCounts(): Promise<{ news: number; service: number }> {
  const result = await getDb().execute(sql`
    select count(*) filter (where p.email_news)::int as news, count(*)::int as service
    from "user" u left join profiles p on p.user_id = u.id
    where u."emailVerified"`);
  const row = result.rows[0] as { news?: number; service?: number } | undefined;
  return { news: Number(row?.news ?? 0), service: Number(row?.service ?? 0) };
}

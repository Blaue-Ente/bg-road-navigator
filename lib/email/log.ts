/**
 * A row per e-mail sent (`email_log`, drizzle/0013_admin_email.sql), for the
 * admin panel. Best effort: without the table or a database nothing is logged
 * and nothing fails. Rows older than LOG_KEEP_DAYS are removed now and then.
 */
import { lt } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { emailLog } from "@/lib/db/schema";
import type { SendResult } from "@/lib/email/send";

export const LOG_KEEP_DAYS = 180;

export interface EmailLogEntry {
  userId?: string | null;
  email: string;
  kind: string;
  campaignId?: string | null;
}

export function logRow(entry: EmailLogEntry, result: SendResult) {
  return {
    userId: entry.userId ?? null,
    email: entry.email,
    kind: entry.kind,
    campaignId: entry.campaignId ?? null,
    status: result.ok ? ("sent" as const) : result.skipped ? ("skipped" as const) : ("failed" as const),
    providerId: result.ok ? result.id : null,
    error: result.ok ? null : result.skipped ? result.reason : result.error,
  };
}

export async function logEmails(rows: ReturnType<typeof logRow>[]): Promise<void> {
  if (!rows.length || !isDatabaseConfigured()) return;
  try {
    await getDb().insert(emailLog).values(rows);
  } catch {
    // Table not set up yet: the e-mail itself was still sent.
  }
}

export async function logEmail(entry: EmailLogEntry, result: SendResult): Promise<void> {
  await logEmails([logRow(entry, result)]);
}

export async function purgeOldEmailLog(now = new Date()): Promise<void> {
  if (!isDatabaseConfigured()) return;
  try {
    const cutoff = new Date(now.getTime() - LOG_KEEP_DAYS * 86_400_000);
    await getDb().delete(emailLog).where(lt(emailLog.createdAt, cutoff));
  } catch {
    // ignore
  }
}

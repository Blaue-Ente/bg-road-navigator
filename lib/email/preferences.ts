/**
 * The newsletter consent on the profile (drizzle/0013_admin_email.sql).
 * Without the columns, reads give null ("not set up") and writes throw, which
 * the routes turn into a "not set up yet" answer.
 */
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { profileEmail } from "@/lib/db/schema";
import type { Locale } from "@/lib/i18n/locale";

export async function getNewsPreference(userId: string): Promise<boolean | null> {
  try {
    const [row] = await getDb()
      .select({ on: profileEmail.emailNews })
      .from(profileEmail)
      .where(eq(profileEmail.userId, userId));
    return row ? row.on : false;
  } catch {
    return null;
  }
}

export async function setNewsPreference(userId: string, on: boolean, locale?: Locale): Promise<boolean> {
  const result = await getDb()
    .update(profileEmail)
    .set({ emailNews: on, emailNewsAt: new Date(), ...(locale ? { locale } : {}) })
    .where(eq(profileEmail.userId, userId))
    .returning({ id: profileEmail.userId });
  return result.length > 0;
}

/** Remembers the language a new driver signed up in, for announcement footers. Best effort. */
export async function rememberLocale(userId: string, locale: Locale): Promise<void> {
  try {
    await getDb().execute(sql`update profiles set locale = ${locale} where user_id = ${userId} and locale is null`);
  } catch {
    // 0013 not applied yet
  }
}

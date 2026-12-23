import { revalidateTag, unstable_cache } from "next/cache";
import { isDatabaseConfigured } from "@/lib/db";
import { nextNakordoniRunAt } from "@/lib/nakordoni/refresh";

/**
 * When the Nakordoni refresh next has something to do, kept in Next's shared
 * data cache. Something outside Vercel calls the job every 15 minutes; each call
 * used to wake Neon only to find every row still fresh. Every run expires it.
 */
const TAG = "nakordoni-next-run";
const REFRESH_SECONDS = 6 * 60 * 60;

const readNextRun = unstable_cache(
  async (): Promise<number> => (await nextNakordoniRunAt(new Date())).getTime(),
  [TAG],
  { tags: [TAG], revalidate: REFRESH_SECONDS }
);

/** The next run's time when it is still ahead, or null when the job should run. */
export async function nakordoniRestsUntil(now: Date): Promise<Date | null> {
  if (!isDatabaseConfigured()) return null;
  try {
    const next = await readNextRun();
    return next > now.getTime() ? new Date(next) : null;
  } catch {
    // Unknown (missing table, database away): the job itself reports it.
    return null;
  }
}

/** Call after a run, from a route handler. */
export function forgetNextRun(): void {
  revalidateTag(TAG, { expire: 0 });
}

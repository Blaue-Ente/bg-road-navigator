import { revalidateTag, unstable_cache } from "next/cache";
import { nextPendingPushAt } from "@/lib/db/push";

/**
 * When the next trip notice is due, kept in Next's shared data cache.
 *
 * The push job is called every minute. Asking Neon each time kept the database
 * awake day and night (about 77 USD a month), so the job reads this instead and
 * opens the database only when a notice is due. A new trip schedule and every
 * send expire it; the hourly refresh is only a safety net.
 */
const TAG = "push-next-due";
const REFRESH_SECONDS = 60 * 60;

const readNextDue = unstable_cache(
  async (): Promise<number | null> => {
    const next = await nextPendingPushAt(new Date());
    return next ? next.getTime() : null;
  },
  [TAG],
  { tags: [TAG], revalidate: REFRESH_SECONDS }
);

export async function pushIsDue(now: Date): Promise<boolean> {
  const next = await readNextDue();
  return next !== null && next <= now.getTime();
}

/** Call after the queue changed, from a route handler. */
export function forgetNextDue(): void {
  revalidateTag(TAG, { expire: 0 });
}

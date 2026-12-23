/**
 * A border wait counts as current only for one hour after it was measured (the
 * provider's own reading time, not the time we fetched it). Anything older is
 * never shown or used as the wait now, on the screen or in the planner.
 */
export const CURRENT_WAIT_MAX_AGE_MS = 60 * 60 * 1000;
/** Clocks differ a little; a reading further in the future is not trusted. */
const CLOCK_SKEW_MS = 5 * 60 * 1000;

export function readingAgeMs(observedAt: string | null | undefined, now: Date): number | null {
  if (!observedAt) return null;
  const age = now.getTime() - new Date(observedAt).getTime();
  return Number.isFinite(age) ? age : null;
}

/** False for a reading without a time: its age cannot be known. */
export function isCurrentReading(observedAt: string | null | undefined, now: Date): boolean {
  const age = readingAgeMs(observedAt, now);
  return age != null && age >= -CLOCK_SKEW_MS && age <= CURRENT_WAIT_MAX_AGE_MS;
}

/** Whole minutes since the reading, at least 1; null when it is not current. */
export function currentReadingMinutes(
  observedAt: string | null | undefined,
  now: Date
): number | null {
  if (!isCurrentReading(observedAt, now)) return null;
  return Math.max(1, Math.round(readingAgeMs(observedAt, now)! / 60_000));
}

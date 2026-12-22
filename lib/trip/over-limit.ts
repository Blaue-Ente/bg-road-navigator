import { isOverLimit } from "@/lib/trip/speed-limits";

/** Over the limit for this long before anything is said. */
const SUSTAINED_MS = 6_000;
/** While it goes on, the sound comes again after this. */
const REPEAT_MS = 120_000;

/**
 * "You are over the limit, slow down." Looks at the speed and the posted limit
 * only, everywhere on the road: it must never know about cameras, because in
 * some countries a hint that appears before one is a banned camera warning.
 */
export class OverLimitWatch {
  private limit: number | null = null;
  private sinceMs: number | null = null;
  private soundedMs: number | null = null;

  observe(input: { speed: number | null; limit: number | null; atMs: number }): {
    over: boolean;
    sound: boolean;
  } {
    const { speed, limit, atMs } = input;
    // Below the limit again, or not known: over. A new sign gives time to slow down.
    const ended = speed == null || limit == null || speed <= limit;
    if (ended || limit !== this.limit) {
      this.sinceMs = null;
      this.soundedMs = null;
    }
    this.limit = limit;
    if (ended) return { over: false, sound: false };
    if (this.sinceMs == null) {
      if (!isOverLimit(speed, limit)) return { over: false, sound: false };
      this.sinceMs = atMs;
    }
    if (atMs - this.sinceMs < SUSTAINED_MS) return { over: false, sound: false };
    const sound = this.soundedMs == null || atMs - this.soundedMs >= REPEAT_MS;
    if (sound) this.soundedMs = atMs;
    return { over: true, sound };
  }
}

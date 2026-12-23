import { describe, expect, it } from "vitest";
import { waitFreshness } from "@/lib/borders/wait-freshness";
import { catalog } from "@/lib/i18n/locale";
import { newestReading } from "@/lib/nakordoni/cached-waits";

const now = new Date("2026-12-23T13:00:00.000Z");
const ago = (min: number) => new Date(now.getTime() - min * 60_000).toISOString();
const say = (wait_source: string, last_updated: string) =>
  waitFreshness({ wait_source, last_updated }, catalog("en"), "en", now);

describe("what the screen says about a border wait", () => {
  it("calls only a reading under an hour old measured", () => {
    expect(say("current", ago(12))).toMatchObject({ measured: true, caption: "measured 12 min ago" });
    expect(say("current", ago(61))).toMatchObject({ measured: false, heading: "Expected wait" });
  });

  it("names forecasts and usual waits for what they are", () => {
    expect(say("forecast", "2026-12-23T13:12:00Z").caption).toBe("forecast for 15:12, not measured");
    expect(say("day_stats", ago(5)).caption).toBe("usual for this hour, not measured");
    expect(say("local_typical", ago(0)).measured).toBe(false);
  });

  it("keeps the newest of two readings", () => {
    const row = (min: number) => ({
      waitMin: min,
      queueNow: 1,
      quality: null,
      observedAt: ago(min),
      ageMin: null,
    });
    expect(newestReading(row(40), row(5), null)?.waitMin).toBe(5);
  });
});

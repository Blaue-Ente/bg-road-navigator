import { describe, expect, it } from "vitest";
import { OverLimitWatch } from "@/lib/trip/over-limit";

function drive(watch: OverLimitWatch, from: number, seconds: number, speed: number | null, limit: number | null) {
  let sounds = 0;
  let over = false;
  for (let s = 0; s < seconds; s++) {
    const seen = watch.observe({ speed, limit, atMs: (from + s) * 1000 });
    over = seen.over;
    if (seen.sound) sounds += 1;
  }
  return { over, sounds };
}

describe("reminder over the limit", () => {
  it("comes after a few seconds, sounds once and ends below the limit", () => {
    const watch = new OverLimitWatch();
    expect(drive(watch, 0, 6, 100, 90)).toEqual({ over: false, sounds: 0 });
    expect(drive(watch, 6, 30, 100, 90)).toEqual({ over: true, sounds: 1 });
    // Not switched off and on by a kilometre per hour.
    expect(drive(watch, 36, 5, 92, 90).over).toBe(true);
    expect(drive(watch, 41, 1, 90, 90).over).toBe(false);
  });

  it("sounds again when it goes on for minutes", () => {
    expect(drive(new OverLimitWatch(), 0, 200, 100, 90).sounds).toBe(2);
  });

  it("says nothing for a little over, an unknown limit or speed, and gives time after a new sign", () => {
    expect(drive(new OverLimitWatch(), 0, 60, 93, 90).over).toBe(false);
    expect(drive(new OverLimitWatch(), 0, 60, 200, null).over).toBe(false);
    expect(drive(new OverLimitWatch(), 0, 60, null, 90).over).toBe(false);
    const watch = new OverLimitWatch();
    drive(watch, 0, 20, 100, 90);
    expect(drive(watch, 20, 5, 100, 60).over).toBe(false);
    expect(drive(watch, 25, 5, 100, 60).over).toBe(true);
  });
});

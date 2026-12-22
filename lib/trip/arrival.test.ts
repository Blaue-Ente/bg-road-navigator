import { describe, expect, it } from "vitest";
import { ArrivalWatch, type Arrival } from "@/lib/trip/arrival";

/** A straight road north to the end at latitude 43; 1 m is about 0.000009 degrees. */
const END = { lng: 23, lat: 43 };
const M = 1 / 111_195;
const at = (metresToEnd: number) => ({ lng: 23, lat: 43 - metresToEnd * M });

function look(
  watch: ArrivalWatch,
  metres: number,
  seconds: number,
  extra: { accuracyM?: number; fixAt?: number; remainingKm?: number } = {}
): Arrival | null {
  return watch.observe({
    position: at(metres),
    atMs: (extra.fixAt ?? seconds) * 1000,
    nowMs: seconds * 1000,
    accuracyM: extra.accuracyM ?? 10,
    remainingKm: extra.remainingKm ?? metres / 1000,
    roadEnd: END,
    destination: END,
    totalKm: 200,
  });
}

describe("ArrivalWatch", () => {
  it("is sure after two positions at the end", () => {
    const watch = new ArrivalWatch();
    expect(look(watch, 5_000, 0)).toBeNull();
    expect(look(watch, 200, 100)).toBeNull();
    expect(look(watch, 40, 110)).toBeNull();
    expect(look(watch, 20, 112)).toBe("there");
    // Looking for a parking place does not take it back.
    expect(look(watch, 300, 200)).toBe("there");
  });

  it("does not count one position twice", () => {
    const watch = new ArrivalWatch();
    look(watch, 5_000, 0);
    expect(look(watch, 40, 110, { fixAt: 110 })).toBeNull();
    expect(look(watch, 40, 111, { fixAt: 110 })).toBeNull();
  });

  it("does not end a round trip where it begins", () => {
    const watch = new ArrivalWatch();
    for (let s = 0; s < 600; s += 10) {
      expect(look(watch, 20, s, { remainingKm: 200 })).toBeNull();
    }
    look(watch, 3_000, 700, { remainingKm: 190 });
    // Passing the end again early on is not the end either.
    expect(look(watch, 20, 900, { remainingKm: 150 })).toBeNull();
    expect(look(watch, 20, 902, { remainingKm: 150 })).toBeNull();
    look(watch, 2_000, 5_000, { remainingKm: 2 });
    look(watch, 20, 5_100, { remainingKm: 0.02 });
    expect(look(watch, 20, 5_102, { remainingKm: 0.02 })).toBe("there");
  });

  it("asks when the car stands near the end, and takes it back when it drives on", () => {
    const watch = new ArrivalWatch();
    look(watch, 5_000, 0);
    expect(look(watch, 250, 100)).toBeNull();
    expect(look(watch, 245, 150)).toBeNull();
    // The phone sends nothing new while it stands: the clock is enough.
    expect(look(watch, 245, 195, { fixAt: 150 })).toBe("near");
    expect(look(watch, 100, 220)).toBeNull();
    look(watch, 20, 230);
    expect(look(watch, 20, 232)).toBe("there");
  });

  it("takes five minutes elsewhere in the town, and no traffic light", () => {
    const watch = new ArrivalWatch();
    look(watch, 6_000, 0);
    look(watch, 2_000, 100);
    expect(look(watch, 2_000, 220)).toBeNull();
    expect(look(watch, 2_000, 405)).toBe("near");
  });

  it("leaves the driver alone after 'still driving' until the car has moved", () => {
    const watch = new ArrivalWatch();
    look(watch, 5_000, 0);
    look(watch, 20, 100);
    expect(look(watch, 20, 102)).toBe("there");
    watch.dismiss(at(20));
    expect(look(watch, 20, 104)).toBeNull();
    expect(look(watch, 25, 400)).toBeNull();
    look(watch, 700, 500);
    look(watch, 20, 600);
    expect(look(watch, 20, 602)).toBe("there");
  });
});

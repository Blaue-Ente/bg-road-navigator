import { describe, expect, it } from "vitest";
import { announceDistanceM, buildDeck } from "@/lib/trip/turn-deck";
import type { TurnPoint } from "@/lib/trip/next-turn";
import type { PlanStop } from "@/lib/planner/types";

const turn = (atKm: number, type = "turn"): TurnPoint =>
  ({
    atKm,
    maneuver: { type, modifier: "right", instruction_bg: `turn ${atKm}`, coords: { lng: 0, lat: 0 } },
  }) as TurnPoint;

const stop = (id: string, km: number, extra: Partial<PlanStop> = {}) =>
  ({ id, title: id, kinds: ["rest"], optional: false, distance_from_start_km: km, ...extra }) as PlanStop;

const base = {
  alongKm: 10,
  totalKm: 300,
  destinationLabel: "Vidin",
  nowMs: 0,
  plannedKmh: 90,
};

describe("buildDeck", () => {
  const turns = [turn(9), turn(11.5), turn(14), turn(20), turn(30), turn(300, "arrive")];
  const stops = [stop("sight", 12, { optional: true, kinds: ["sight"] }), stop("rest", 50), stop("fuel", 120)];

  it("keeps the next stop in front while the turn is still far", () => {
    const deck = buildDeck({ ...base, turns, stops, speedMps: 10 });
    expect(deck[0]).toMatchObject({ kind: "stop", id: "stop-rest", distanceM: 40000 });
    // The coming turns wait behind it, nearest first, at most three.
    expect(deck.filter((c) => c.kind === "turn").map((c) => c.distanceM)).toEqual([1500, 4000, 10000]);
  });

  it("brings a turn to the front in time for the speed", () => {
    // 1.5 km ahead: in front on the motorway (2 km), not yet in town (300 m).
    expect(buildDeck({ ...base, turns, stops, speedMps: 33 })[0]).toMatchObject({
      kind: "turn",
      distanceM: 1500,
      urgent: false,
    });
    expect(buildDeck({ ...base, turns, stops, speedMps: 10 })[0]!.kind).toBe("stop");
    expect(buildDeck({ ...base, alongKm: 11.3, turns, stops, speedMps: 10 })[0]).toMatchObject({
      kind: "turn",
      distanceM: 200,
      urgent: false,
    });
    expect(buildDeck({ ...base, alongKm: 11.4, turns, stops, speedMps: 10 })[0]).toMatchObject({
      kind: "turn",
      urgent: true,
    });
  });

  it("times the turn by the current speed and the stops by the plan", () => {
    const deck = buildDeck({ ...base, alongKm: 10.5, turns, stops, speedMps: 25 });
    const front = deck[0]!;
    expect(front.kind).toBe("turn");
    expect(front.etaMs).toBe((1000 / 25) * 1000);
    const rest = deck.find((c) => c.id === "stop-rest")!;
    expect(rest.etaMs).toBeCloseTo((39500 / 25) * 1000, -1);
  });

  it("ends with the destination and skips optional places", () => {
    const deck = buildDeck({ ...base, turns: null, stops, speedMps: null });
    expect(deck.map((c) => c.id)).toEqual(["stop-rest", "stop-fuel", "destination"]);
    expect(buildDeck({ ...base, turns: null, stops: [], speedMps: null }).map((c) => c.id)).toEqual([
      "destination",
    ]);
  });

  it("announces earlier at higher speed", () => {
    expect(announceDistanceM(null)).toBe(300);
    expect(announceDistanceM(15)).toBe(800);
    expect(announceDistanceM(30)).toBe(2000);
  });
});

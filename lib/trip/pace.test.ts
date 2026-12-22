import { describe, expect, it } from "vitest";
import { tripNotices } from "@/lib/trip/notices";
import { buildPace, etaAtKm, minutesAt, minutesBetween } from "@/lib/trip/pace";
import { tripProgress } from "@/lib/trip/progress";
import { rerouteTarget, spliceDetour } from "@/lib/trip/reroute";
import { resolveTripPreferences } from "@/lib/planner/preferences";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import type { RouteManeuver } from "@/types/route.types";

const step = (km: number, min: number) =>
  ({ type: "continue", distance_m: km * 1000, duration_s: min * 60, coords: { lng: 0, lat: 0 }, instruction_bg: "" }) as RouteManeuver;

const coordinates = Array.from({ length: 24 }, (_, i) => [i * 0.09, 0]);

/** About 230 km: a motorway and ten slow kilometres at the end. */
function plan(extra: { stops?: PlanStop[] } = {}): TripPlannerResult {
  return {
    generated_at: "2026-12-22T14:00:00.000Z",
    preferences: resolveTripPreferences({}),
    route: {
      distance_km: 230,
      duration_min: 150,
      destination: { label: "End", lng: 2.07, lat: 0 },
      geometry: { type: "LineString", coordinates },
      maneuvers: [step(220, 125), step(10, 25)],
    },
    border: { chosen: null },
    stops: extra.stops ?? [],
    weather: { segments: [] },
  } as unknown as TripPlannerResult;
}

describe("pace of a road", () => {
  it("times each piece by itself", () => {
    const { route } = plan();
    expect(minutesBetween(route, 0, 230)).toBeCloseTo(150, 5);
    expect(minutesBetween(route, 220, 230)).toBeCloseTo(25, 5);
    expect(minutesBetween(route, 110, 220)).toBeCloseTo(62.5, 5);
  });

  it("falls back to the average when the turn list does not cover the road", () => {
    const pace = buildPace(200, 120, [step(20, 30), step(30, 10)]);
    expect(minutesAt(pace, 100)).toBeCloseTo(60, 5);
    expect(minutesAt(buildPace(200, 120, undefined), 50)).toBeCloseTo(30, 5);
  });

  it("adds the time planned at the stops still ahead", () => {
    const stop = (id: string, km: number, dwell: number, sleep?: number) =>
      ({ id, kinds: ["break"], optional: false, distance_from_start_km: km, dwell_min: dwell, sleep_min: sleep }) as unknown as PlanStop;
    const withStops = plan({ stops: [stop("a", 50, 15), stop("b", 110, 30, 480)] });
    expect(etaAtKm(withStops, 0, 110, 0) / 60_000).toBeCloseTo(62.5 + 15, 5);
    expect(etaAtKm(withStops, 60, 230, 0) / 60_000).toBeCloseTo(150 - (60 * 125) / 220 + 510, 5);
  });
});

describe("a new road close to the end", () => {
  // A real drive: 230 km done in two and a half hours, then a new road over
  // 4 km of village streets. Its 20 km/h made that "11.6 h on the road today".
  const next = spliceDetour({
    plan: plan(),
    alongKm: 226,
    detour: {
      geometry: { type: "LineString", coordinates: [[2.03, 0.001], [2.07, 0]] },
      distance_km: 4,
      duration_min: 12,
      maneuvers: [step(2, 5), step(2, 7)],
    },
    target: rerouteTarget(plan(), 226),
  }) as TripPlannerResult;

  it("keeps the hours driven, not the kilometres at the new road's speed", () => {
    expect(next.route.day_carry_min).toBe(140);
    const progress = { ...tripProgress({ plan: next, position: null, nowMs: 0 }), alongKm: 2, remainingKm: 2 };
    expect(tripNotices({ plan: next, progress })).toEqual([]);
  });

  it("never claims more driving than the trip has lasted", () => {
    const old = { ...next, route: { ...next.route, day_carry_min: undefined, rest_carry_min: undefined } };
    const progress = { ...tripProgress({ plan: old, position: null, nowMs: 0 }), alongKm: 2, remainingKm: 2 };
    expect(tripNotices({ plan: old, progress }).some((n) => n.kind === "longDay")).toBe(true);
    expect(tripNotices({ plan: old, progress, elapsedMin: 160 })).toEqual([]);
  });
});

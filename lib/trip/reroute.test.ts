import { describe, expect, it } from "vitest";
import {
  REROUTE_COOLDOWN_MS,
  RerouteWatch,
  rerouteTarget,
  spliceDetour,
} from "@/lib/trip/reroute";
import { tripNotices } from "@/lib/trip/notices";
import { tripProgress } from "@/lib/trip/progress";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";

const T0 = 1_000_000;

describe("RerouteWatch", () => {
  const off = (watch: RerouteWatch, atMs: number, offRouteM = 600) =>
    watch.observe({ offRouteM, atMs, accuracyM: 15, remainingKm: 100 });

  it("waits for several fixes over some seconds", () => {
    const watch = new RerouteWatch();
    expect(off(watch, T0)).toBe("watching");
    expect(off(watch, T0 + 5_000)).toBe("watching");
    expect(off(watch, T0 + 9_000)).toBe("watching");
    expect(off(watch, T0 + 13_000)).toBe("reroute");
    // One request at a time.
    expect(off(watch, T0 + 14_000)).toBe("waiting");
  });

  it("forgets a stray fix once the driver is back on the line", () => {
    const watch = new RerouteWatch();
    off(watch, T0);
    off(watch, T0 + 5_000);
    expect(off(watch, T0 + 9_000, 40)).toBe("on");
    expect(off(watch, T0 + 13_000)).toBe("watching");
  });

  it("ignores imprecise fixes and small offsets", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 6; i++) {
      expect(
        watch.observe({ offRouteM: 900, atMs: T0 + i * 5_000, accuracyM: 400, remainingKm: 100 })
      ).toBe("on");
    }
    for (let i = 0; i < 6; i++) {
      expect(off(watch, T0 + i * 5_000, 200)).toBe("on");
    }
  });

  it("needs more distance when the GPS error is large", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 6; i++) {
      expect(
        watch.observe({ offRouteM: 330, atMs: T0 + i * 5_000, accuracyM: 140, remainingKm: 100 })
      ).toBe("on");
    }
  });

  it("spaces out requests after a success and after a failure", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 4; i++) off(watch, T0 + i * 5_000);
    watch.settle(false, T0 + 16_000);
    expect(off(watch, T0 + 30_000)).toBe("waiting");
    expect(off(watch, T0 + 62_000)).toBe("reroute");
    watch.settle(true, T0 + 63_000);
    for (let i = 1; i <= 4; i++) {
      expect(off(watch, T0 + 63_000 + i * 5_000)).toBe("waiting");
    }
    expect(off(watch, T0 + 63_000 + REROUTE_COOLDOWN_MS + 20_000)).toBe("reroute");
  });

  it("does not replan right at the end of the trip", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 6; i++) {
      expect(
        watch.observe({ offRouteM: 600, atMs: T0 + i * 5_000, accuracyM: 10, remainingKm: 0.3 })
      ).toBe("watching");
    }
  });
});

// 0.1° steps along the equator: about 11.12 km each, 111.2 km in all.
const coordinates = Array.from({ length: 11 }, (_, i) => [i * 0.1, 0]);

function stop(id: string, km: number, extra: Partial<PlanStop> = {}): PlanStop {
  return {
    id,
    kinds: ["fuel"],
    title: id,
    distance_from_start_km: km,
    optional: false,
    coords: { lng: km / 111.2, lat: 0 },
    ...extra,
  } as PlanStop;
}

const plan = {
  generated_at: "2026-12-20T08:00:00.000Z",
  preferences: { break_every_min: 120 },
  route: {
    distance_km: 111.2,
    duration_min: 111,
    destination: { label: "End", lng: 1, lat: 0 },
    geometry: { type: "LineString", coordinates },
    maneuvers: [
      { type: "turn", modifier: "left", instruction_bg: "early", coords: { lng: 0.15, lat: 0 } },
      { type: "turn", modifier: "right", instruction_bg: "late", coords: { lng: 0.85, lat: 0 } },
    ],
  },
  stops: [
    stop("passed", 10),
    stop("skipped", 30, { optional: true }),
    stop("next", 60),
    stop("later", 90, { kinds: ["overnight"] }),
  ],
  weather: {
    segments: [
      { distance_from_start_km: 5 },
      { distance_from_start_km: 40 },
      { distance_from_start_km: 100 },
    ],
  },
} as unknown as TripPlannerResult;

describe("rerouteTarget", () => {
  it("leads to the next planned stop, then the destination", () => {
    expect(rerouteTarget(plan, 25).stop?.id).toBe("next");
    expect(rerouteTarget(plan, 95)).toMatchObject({ stop: null, label: "End" });
  });
});

describe("spliceDetour", () => {
  // The driver left the road at km 25 and is 2 km north of it.
  const detour = {
    geometry: {
      type: "LineString" as const,
      coordinates: [
        [0.225, 0.018],
        [0.54, 0],
      ],
    },
    distance_km: 40,
    duration_min: 35,
    maneuvers: [
      { type: "turn", modifier: "right", instruction_bg: "back", distance_m: 0, duration_s: 0, coords: { lng: 0.3, lat: 0.01 } },
    ],
  };
  const next = spliceDetour({
    plan,
    alongKm: 25,
    detour,
    target: rerouteTarget(plan, 25),
  }) as TripPlannerResult;

  it("joins the new road to the planned road after the stop", () => {
    const line = next.route.geometry.coordinates;
    expect(line[0]).toEqual([0.225, 0.018]);
    expect(line[2]![0]).toBeCloseTo(0.6, 9);
    expect(line.at(-1)).toEqual([1, 0]);
    expect(next.route.distance_km).toBeCloseTo(40 + 51.2, 1);
    expect(next.route.duration_min).toBe(Math.round(35 + (111 * 51.2) / 111.2));
    expect(next.route.reroute_count).toBe(1);
  });

  it("counts the stops from here and drops what is behind", () => {
    expect(next.stops.map((s) => [s.id, s.distance_from_start_km])).toEqual([
      ["next", 40],
      ["later", 70],
    ]);
    expect(next.weather.segments.map((s) => s.distance_from_start_km)).toEqual([15, 80]);
  });

  it("keeps the detour's turns and the planned turns after the stop", () => {
    expect(next.route.maneuvers?.map((m) => m.instruction_bg)).toEqual(["back", "late"]);
  });

  it("carries the driving since the last rest into the notices", () => {
    expect(next.route.rest_carry_km).toBe(15);
    expect(next.route.day_carry_km).toBe(25);
    // 100 km of the new road later the driver has done 115 km since the rest.
    const progress = tripProgress({
      plan: next,
      position: null,
      nowMs: T0,
    });
    const notices = tripNotices({
      plan: next,
      progress: { ...progress, alongKm: 30, next: null },
    });
    // 45 km since the last rest at about 100 km/h is well under two hours.
    expect(notices.find((n) => n.kind === "rest")).toBeUndefined();
  });

  it("goes straight to the destination when no stop is left", () => {
    const last = spliceDetour({
      plan,
      alongKm: 95,
      detour: { ...detour, distance_km: 8, duration_min: 7 },
      target: rerouteTarget(plan, 95),
    });
    expect(last.stops).toEqual([]);
    expect(last.route.geometry.coordinates).toEqual(detour.geometry.coordinates);
    expect(last.route.distance_km).toBe(8);
    expect(last.route.maneuvers?.map((m) => m.instruction_bg)).toEqual(["back"]);
  });
});

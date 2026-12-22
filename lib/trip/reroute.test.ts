import { describe, expect, it } from "vitest";
import {
  REROUTE_COOLDOWN_MS,
  RerouteWatch,
  offLimitM,
  rerouteTarget,
  spliceDetour,
  targetRefused,
  type RerouteObservation,
} from "@/lib/trip/reroute";
import { tripNotices } from "@/lib/trip/notices";
import { tripProgress } from "@/lib/trip/progress";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";

const T0 = 1_000_000;

describe("RerouteWatch", () => {
  const see = (
    watch: RerouteWatch,
    atMs: number,
    offRouteM: number,
    extra: Partial<RerouteObservation> = {}
  ) => watch.observe({ offRouteM, atMs, accuracyM: 10, remainingKm: 100, ...extra });

  it("waits a few seconds when the driver is only a little off", () => {
    const watch = new RerouteWatch();
    expect(see(watch, T0, 100)).toBe("watching");
    expect(see(watch, T0 + 2_000, 110)).toBe("watching");
    expect(see(watch, T0 + 4_000, 120)).toBe("watching");
    expect(see(watch, T0 + 6_000, 130)).toBe("reroute");
    // One request at a time.
    expect(see(watch, T0 + 7_000, 140)).toBe("waiting");
  });

  it("is quicker when the driver clearly turned off, or is far away", () => {
    const turned = new RerouteWatch();
    expect(see(turned, T0, 70, { headingOffDeg: 90, speedMps: 10 })).toBe("watching");
    expect(see(turned, T0 + 3_000, 90, { headingOffDeg: 90, speedMps: 10 })).toBe("reroute");
    const far = new RerouteWatch();
    see(far, T0, 600);
    expect(see(far, T0 + 3_000, 600)).toBe("reroute");
  });

  it("is tighter in town than on a motorway", () => {
    expect(offLimitM(8, 5)).toBe(45);
    expect(offLimitM(16, 5)).toBe(60);
    expect(offLimitM(33, 5)).toBe(80);
    expect(offLimitM(33, 60)).toBe(150);
  });

  it("does not take a stop, parking or a queue for another road", () => {
    const parked = new RerouteWatch();
    const pullingIn = new RerouteWatch();
    for (let i = 0; i < 8; i++) {
      expect(see(parked, T0 + i * 3_000, 200, { speedMps: 0.4 })).toBe("watching");
      expect(see(pullingIn, T0 + i * 3_000, 200, { speedMps: 6, nearStopM: 150 })).toBe("watching");
    }
  });

  it("forgets a stray fix once the driver is back on the line", () => {
    const watch = new RerouteWatch();
    see(watch, T0, 600);
    expect(see(watch, T0 + 1_000, 20)).toBe("on");
    expect(see(watch, T0 + 5_000, 600)).toBe("watching");
  });

  it("ignores imprecise fixes, and asks for more distance when the GPS error is large", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 6; i++) {
      expect(see(watch, T0 + i * 5_000, 900, { accuracyM: 400 })).toBe("on");
      expect(see(watch, T0 + i * 5_000 + 1, 330, { accuracyM: 140 })).toBe("on");
    }
  });

  it("asks again soon after a new road, and ever more slowly after failures", () => {
    const watch = new RerouteWatch();
    see(watch, T0, 600);
    expect(see(watch, T0 + 3_000, 600)).toBe("reroute");
    watch.settle(false, T0 + 4_000);
    expect(see(watch, T0 + 10_000, 600)).toBe("waiting");
    expect(see(watch, T0 + 19_000, 600)).toBe("reroute");
    watch.settle(false, T0 + 20_000);
    expect(see(watch, T0 + 40_000, 600)).toBe("waiting");
    expect(see(watch, T0 + 50_000, 600)).toBe("reroute");
    watch.settle(true, T0 + 51_000);
    expect(see(watch, T0 + 55_000, 600)).toBe("waiting");
    expect(see(watch, T0 + 51_000 + REROUTE_COOLDOWN_MS, 600)).toBe("reroute");
  });

  it("stays well under the server's 30 requests a minute", () => {
    const watch = new RerouteWatch();
    let asked = 0;
    for (let ms = 0; ms < 60_000; ms += 1_000) {
      if (see(watch, T0 + ms, 900) === "reroute") {
        asked += 1;
        watch.settle(true, T0 + ms);
      }
    }
    expect(asked).toBeGreaterThan(2);
    expect(asked).toBeLessThanOrEqual(6);
  });

  it("does not replan right at the end of the trip", () => {
    const watch = new RerouteWatch();
    for (let i = 0; i < 6; i++) {
      expect(see(watch, T0 + i * 5_000, 600, { remainingKm: 0.3 })).toBe("watching");
    }
  });

  it("can be told to ask at once, but only once at a time", () => {
    const watch = new RerouteWatch();
    expect(watch.force(T0)).toBe(true);
    expect(watch.force(T0 + 1)).toBe(false);
    watch.drop();
    expect(watch.force(T0 + 2)).toBe(true);
    watch.settle(false, T0 + 3);
    expect(watch.force(T0 + 1_000)).toBe(false);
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

  it("remembers which stop the new road leads to, and how much was driven on the tank", () => {
    expect(next.route.leads_to).toBe("next");
    // The fuel stop at km 10 is behind: 15 km since a full tank.
    expect(next.route.fuel_carry).toEqual({ km: 15, level: 1 });
    expect(targetRefused(next)).toBe(false);
    expect(targetRefused({ ...next, stops: next.stops.slice(1) })).toBe(true);
    expect(targetRefused(plan)).toBe(false);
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

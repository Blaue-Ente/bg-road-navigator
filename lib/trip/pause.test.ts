import { describe, expect, it } from "vitest";
import { resolveTripPreferences } from "@/lib/planner/preferences";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { ArrivalWatch } from "@/lib/trip/arrival";
import { tripNotices } from "@/lib/trip/notices";
import {
  PauseWatch,
  lastBreak,
  parsePause,
  planAfterPause,
  roadOf,
  startForSchedule,
} from "@/lib/trip/pause";
import type { TripProgress } from "@/lib/trip/progress";
import { TripRecorder, startRecording } from "@/lib/trip/recorder";
import { spliceDetour } from "@/lib/trip/reroute";

const MIN = 60_000;
const T0 = Date.UTC(2027, 0, 5, 6);
const iso = (min: number) => new Date(T0 + min * MIN).toISOString();
// Due east along the equator: one degree is about 111.3 km.
const KM = 1 / 111.32;

const stop = (id: string, km: number, kinds = ["rest"]) =>
  ({
    id,
    title: id,
    kinds,
    optional: false,
    distance_from_start_km: km,
    dwell_min: 20,
    eta: iso(km),
    coords: { lng: km * KM, lat: 0 },
  }) as unknown as PlanStop;

/** 600 km at 60 km/h, so a kilometre is a minute. */
function plan(extra: Partial<TripPlannerResult> = {}): TripPlannerResult {
  return {
    generated_at: "g",
    depart_at: iso(0),
    preferences: resolveTripPreferences({ break_every_min: 120 }),
    vehicle: { level: 0.8, consumption_per_100: 7, energy: "fuel" },
    border: { chosen: null, alternatives: [], note: "" },
    stops: [],
    weather: { segments: [] },
    route: {
      distance_km: 600,
      duration_min: 600,
      total_min: 600,
      arrive_at: iso(600),
      origin: { label: "a", lng: 0, lat: 0 },
      destination: { label: "b", lng: 600 * KM, lat: 0 },
      geometry: {
        type: "LineString",
        coordinates: Array.from({ length: 601 }, (_, km) => [km * KM, 0]),
      },
    },
    ...extra,
  } as unknown as TripPlannerResult;
}

const at = (alongKm: number) =>
  ({ alongKm, next: null, offRouteKm: 0, remainingKm: 600 - alongKm, arriveMs: 0 }) as TripProgress;
const pauseAt = (km: number | null, road = "g|0") => ({ sinceMs: T0, km, road });
const kinds = (p: TripPlannerResult, km: number) =>
  tripNotices({ plan: p, progress: at(km) }).map((notice) => notice.kind);

describe("a long pause is a rest", () => {
  it("starts the driving time anew from 15 minutes on", () => {
    const p = plan();
    expect(roadOf(p)).toBe("g|0");
    expect(kinds(p, 150)).toContain("rest");
    expect(planAfterPause(p, pauseAt(140), T0 + 10 * MIN)).toBe(p);
    const rested = planAfterPause(p, pauseAt(140), T0 + 20 * MIN);
    expect(kinds(rested, 150)).not.toContain("rest");
    expect(kinds(rested, 265)).toContain("rest");
  });

  it("does not count without a place on this road, and asks more of a lorry", () => {
    const p = plan();
    expect(planAfterPause(p, pauseAt(null), T0 + 60 * MIN)).toBe(p);
    expect(planAfterPause(p, pauseAt(140, "g|1"), T0 + 60 * MIN)).toBe(p);
    const truck = plan({ truck: {} as TripPlannerResult["truck"] });
    expect(planAfterPause(truck, pauseAt(140), T0 + 30 * MIN)).toBe(truck);
    expect(planAfterPause(truck, pauseAt(140), T0 + 45 * MIN)).not.toBe(truck);
  });

  it("ends the long day only when it was a night", () => {
    const rested = planAfterPause(plan(), pauseAt(540), T0 + 60 * MIN);
    expect(kinds(rested, 560)).toContain("longDaySoon");
    const slept = planAfterPause(plan(), pauseAt(540), T0 + 7 * 60 * MIN);
    expect(kinds(slept, 560)).not.toContain("longDaySoon");
  });

  it("takes whichever is further on, the stop or the pause", () => {
    const rested = planAfterPause(plan(), pauseAt(140), T0 + 20 * MIN);
    expect(lastBreak(rested, stop("s", 100), 160, "rest")?.km).toBe(140);
    expect(lastBreak(rested, stop("s", 150), 160, "rest")?.id).toBe("s");
    expect(lastBreak(rested, null, 100, "rest")).toBeNull();
  });

  it("stays behind the driver when a new road is found", () => {
    const rested = planAfterPause(plan(), pauseAt(140), T0 + 20 * MIN);
    const next = spliceDetour({
      plan: rested,
      alongKm: 170,
      detour: {
        distance_km: 440,
        duration_min: 440,
        geometry: { type: "LineString", coordinates: [[170 * KM, 0], [600 * KM, 0]] },
        maneuvers: [],
      } as unknown as Parameters<typeof spliceDetour>[0]["detour"],
      target: { stop: null, atKm: 600 },
    });
    expect(next.route.rest_carry_min).toBe(30);
    expect(next.route.day_carry_min).toBe(170);
    expect(next.route.rest_anchor).toBe(`pause-${T0}`);
    expect(next.route.pauses).toBeUndefined();
  });
});

describe("startForSchedule", () => {
  const p = plan({ stops: [stop("s", 200)] });

  it("moves the notices by the pause", () => {
    // At km 100 on time, and again after an hour's pause there.
    expect(startForSchedule(p, 100, T0 + 100 * MIN)?.getTime()).toBe(T0);
    expect(startForSchedule(p, 100, T0 + 160 * MIN)?.getTime()).toBe(T0 + 60 * MIN);
  });

  it("does not time them by a stop added on the way", () => {
    const added = plan({ stops: [stop("new", 120), stop("s", 200)] });
    added.route.added_stops = [{ id: "new", km: 120 }];
    added.stops[0]!.eta = iso(900);
    expect(startForSchedule(added, 100, T0 + 100 * MIN)?.getTime()).toBe(T0 + 20 * MIN);
  });

  it("goes by the arrival when no stop is left", () => {
    expect(startForSchedule(p, 300, T0 + 330 * MIN)?.getTime()).toBe(T0 + 30 * MIN);
  });
});

describe("PauseWatch", () => {
  const drive = (mps: number, everyS: number, count: number, accuracyM = 20) => {
    const watch = new PauseWatch();
    return Array.from({ length: count }, (_, i) =>
      watch.observe({ lng: ((i * everyS * mps) / 1000) * KM, lat: 0, atMs: T0 + i * everyS * 1000, accuracyM })
    ).some(Boolean);
  };

  it("notices driving, not walking or a parked car", () => {
    expect(drive(14, 5, 12)).toBe(true);
    expect(drive(1.5, 5, 100)).toBe(false);
    expect(drive(0, 5, 100)).toBe(false);
  });

  it("does not take a rough position or a long hole for speed", () => {
    const watch = new PauseWatch();
    const jumps = [0, 0.3, 0, 0.3, 0].map((km, i) =>
      watch.observe({ lng: km * KM, lat: 0, atMs: T0 + i * 20_000, accuracyM: 150 })
    );
    expect(jumps.some(Boolean)).toBe(false);
    expect(drive(14, 600, 6)).toBe(false);
  });
});

describe("the trip around a pause", () => {
  it("stands in the report as a stop", () => {
    const recorder = new TripRecorder(startRecording(plan(), T0));
    const fix = (km: number, min: number) =>
      recorder.observe({ lng: km * KM, lat: 0, atMs: T0 + min * MIN, accuracyM: 10, alongKm: km, offRouteM: 0, road: "g|0" });
    for (let min = 0; min <= 30; min += 1) fix(min, min);
    fix(30, 75);
    for (let min = 76; min <= 90; min += 1) fix(min - 45, min);
    expect(recorder.data.stops).toHaveLength(1);
    expect(recorder.data.stops[0]!.toMs - recorder.data.stops[0]!.fromMs).toBe(45 * MIN);
    expect(Math.round(recorder.data.km)).toBe(45);
    expect(recorder.data.gapMs).toBe(0);
  });

  it("is not taken for the arrival close to the end", () => {
    const look = (watch: ArrivalWatch, km: number, min: number) =>
      watch.observe({
        position: { lng: km * KM, lat: 0 },
        atMs: T0 + min * MIN,
        nowMs: T0 + min * MIN,
        remainingKm: 600 - km,
        roadEnd: { lng: 600 * KM, lat: 0 },
        destination: { lng: 600 * KM, lat: 0 },
        totalKm: 600,
      });
    const forgot = new ArrivalWatch();
    look(forgot, 598, 0);
    expect(look(forgot, 598, 40)).toBe("near");
    const rested = new ArrivalWatch();
    look(rested, 598, 0);
    rested.rested();
    expect(look(rested, 598, 40)).toBeNull();
  });

  it("is read back after a reload", () => {
    expect(parsePause({ sinceMs: 5, km: 1, road: "g|0" })).toEqual({ sinceMs: 5, km: 1, road: "g|0" });
    expect(parsePause({ sinceMs: 5, road: "g|0" })?.km).toBeNull();
    expect(parsePause({ km: 1 })).toBeNull();
    expect(parsePause(null)).toBeNull();
  });
});

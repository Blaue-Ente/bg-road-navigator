import { beforeEach, describe, expect, it } from "vitest";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import { addWindow, insertStop, joinManeuvers, nearestAhead } from "@/lib/trip/add-stop";
import { etaAtKm } from "@/lib/trip/pace";
import { targetRefused, type DetourRoute } from "@/lib/trip/reroute";
import type { RouteManeuver } from "@/types/route.types";

// A straight road east along 42° N, a point per kilometre; one minute per km.
const KM = 1 / (111.195 * Math.cos((42 * Math.PI) / 180));
const at = (km: number, north = 0): [number, number] => [23 + km * KM, 42 + north / 111.195];
const point = (km: number, north = 0) => ({ lng: at(km, north)[0], lat: at(km, north)[1] });

const stop = (id: string, km: number, extra: Partial<PlanStop> = {}) =>
  ({
    id,
    kinds: ["rest"],
    title: id,
    coords: point(km),
    distance_from_start_km: km,
    eta: new Date(Date.UTC(2026, 11, 28, 8, km)).toISOString(),
    optional: false,
    dwell_min: 15,
    flags: [],
    ...extra,
  }) as PlanStop;

const turn = (km: number, m: number, type = "turn"): RouteManeuver => ({
  instruction_bg: `${type} ${km}`,
  type,
  distance_m: m * 1000,
  duration_s: m * 60,
  coords: point(km),
});

function planOf(over: Partial<TripPlannerResult> = {}): TripPlannerResult {
  return {
    generated_at: "2026-12-28T08:00:00.000Z",
    depart_at: "2026-12-28T08:00:00.000Z",
    stops: [stop("a", 60), stop("b", 150)],
    vehicle: { level: 1 },
    border: { chosen: null },
    weather: { segments: [], warnings: [], attribution: "" },
    route: {
      distance_km: 200,
      duration_min: 200,
      total_min: 230,
      arrive_at: "2026-12-28T11:50:00.000Z",
      origin: { label: "O", ...point(0) },
      destination: { label: "D", ...point(200) },
      geometry: { type: "LineString", coordinates: Array.from({ length: 201 }, (_, i) => at(i)) },
      maneuvers: [turn(0, 80, "depart"), turn(80, 40), turn(120, 80), turn(200, 0, "arrive")],
    },
    ...over,
  } as unknown as TripPlannerResult;
}

/** Out to a point beside the road and back, as the server answers it. */
function detourVia(fromKm: number, viaKm: number, north: number, toKm: number): DetourRoute {
  const coordinates = [at(fromKm), at(viaKm), at(viaKm, north), at(viaKm), at(toKm)];
  const km = toKm - fromKm + 2 * north;
  const first = viaKm - fromKm + north;
  return {
    geometry: { type: "LineString", coordinates },
    distance_km: km,
    duration_min: km,
    maneuvers: [
      turn(fromKm, first, "depart"),
      turn(viaKm, 0, "arrive"),
      turn(viaKm, km - first, "depart"),
      turn(toKm, 0, "arrive"),
    ],
  };
}

const NOW = Date.UTC(2026, 11, 28, 8, 20);

describe("addWindow", () => {
  it("leaves the planned road shortly before the point and takes it up shortly after", () => {
    const window = addWindow(planOf(), 20, point(100, 4));
    expect(window.leaveKm).toBeCloseTo(90, 0);
    expect(window.backKm).toBeCloseTo(110, 0);
    expect(window.leave?.bearing).toBeCloseTo(90, 0);
    expect(window).toMatchObject({ toEnd: false, backStop: null });
  });

  it("begins at the driver when the point is near or behind", () => {
    expect(addWindow(planOf(), 20, point(25)).leaveKm).toBeNull();
    expect(addWindow(planOf(), 20, point(5, 1)).leaveKm).toBeNull();
  });

  it("does not run past a planned stop on either side", () => {
    const window = addWindow(planOf(), 20, point(148, 20));
    expect(window.leaveKm).toBeGreaterThanOrEqual(60);
    expect(window.backStop?.id).toBe("b");
    expect(addWindow(planOf(), 20, point(62, 20)).leaveKm).toBe(60);
  });

  it("goes to the end when nothing is planned after the point", () => {
    expect(addWindow(planOf(), 20, point(199))).toMatchObject({ toEnd: true, backKm: 200 });
  });

  it("keeps the border the plan chose", () => {
    const border = (km: number) =>
      planOf({ border: { chosen: { coords: point(km) } } as unknown as TripPlannerResult["border"] });
    expect(addWindow(border(95), 70, point(100, 10)).leaveKm).toBeCloseTo(96, 0);
    expect(addWindow(border(105), 70, point(100, 10)).backKm).toBeCloseTo(104, 0);
  });
});

describe("nearestAhead", () => {
  it("looks only at the road still to drive", () => {
    expect(nearestAhead(planOf(), 50, point(30)).km).toBeCloseTo(50, 0);
    expect(nearestAhead(planOf(), 50, point(70, 1))).toMatchObject({ km: expect.closeTo(70, 0) });
  });
});

describe("insertStop", () => {
  const plan = planOf();
  const place = point(100, 4);
  const window = addWindow(plan, 20, place);
  const next = insertStop({
    plan,
    window,
    detour: detourVia(window.leaveKm!, 100, 4, window.backKm),
    stop: { id: "added-1", title: "Cafe", reason: "", coords: place, kind: "rest", dwellMin: 15 },
    nowMs: NOW,
  });

  it("puts the stop between the planned ones, counted from the driver", () => {
    expect(next.stops.map((row) => row.id)).toEqual(["a", "added-1", "b"]);
    const [a, added, b] = next.stops.map((row) => row.distance_from_start_km);
    expect(a).toBeCloseTo(40, 0);
    expect(added).toBeCloseTo(84, 0);
    expect(b).toBeCloseTo(138, 0);
    expect(next.route.distance_km).toBeCloseTo(188, 0);
    expect(next.route.duration_min).toBeCloseTo(188, -1);
  });

  it("moves what comes later by the way out and the stay", () => {
    const before = Date.parse(plan.stops[1]!.eta);
    expect((Date.parse(next.stops[2]!.eta) - before) / 60_000).toBeCloseTo(23, 0);
    expect(next.route.total_min).toBeCloseTo(253, 0);
    // 84 minutes of driving and the 15 at the stop before it.
    expect((Date.parse(next.stops[1]!.eta) - NOW) / 60_000).toBeCloseTo(99, -1);
    expect((etaAtKm(next, 0, next.route.distance_km, NOW) - NOW) / 60_000).toBeCloseTo(188 + 45, -1);
  });

  it("keeps one turn list without setting off or arriving on the way", () => {
    const types = next.route.maneuvers!.map((row) => row.type);
    expect(types[0]).toBe("depart");
    expect(types.filter((type) => type === "depart")).toHaveLength(1);
    expect(types.filter((type) => type === "arrive")).toHaveLength(1);
    // From the driver at 20 to the planned turn at 80.
    expect(next.route.maneuvers![0]!.distance_m).toBeCloseTo(60_000, -3);
  });

  it("asks for another road only when the refused stop is the next one", () => {
    const without = { ...next, stops: next.stops.filter((row) => row.id !== "added-1") };
    expect(targetRefused(next, 0)).toBe(false);
    expect(targetRefused(without, 0)).toBe(false);
    expect(targetRefused(without, 45)).toBe(true);
    expect(targetRefused(without, 90)).toBe(false);
  });
});

describe("joinManeuvers", () => {
  it("adds the length of what it drops to the piece before", () => {
    expect(joinManeuvers([turn(0, 3, "depart"), turn(3, 0, "arrive"), turn(3, 2, "depart"), turn(5, 0, "arrive")])).toMatchObject([
      { type: "depart", distance_m: 5000 },
      { type: "arrive" },
    ]);
  });
});

describe("the added stop in the store", () => {
  beforeEach(() => useRouteStore.getState().clearRoute());

  it("goes away together with the road made for it", () => {
    const plan = planOf();
    const store = useRouteStore.getState();
    store.setTripPlan(plan);
    const next = { ...plan, stops: [stop("added-1", 30), ...plan.stops] };
    store.addStop(next, "added-1", 8);
    expect(useRouteStore.getState().addUndo?.extraKm).toBe(8);
    store.skipStop("added-1");
    expect(useRouteStore.getState().tripPlan).toBe(plan);
    expect(useRouteStore.getState().addUndo).toBeNull();
  });

  it("is refused like any other stop once a new road came after it", () => {
    const plan = planOf({ stops: [stop("added-1", 30), stop("a", 60)] });
    const store = useRouteStore.getState();
    store.setTripPlan(planOf());
    store.addStop(plan, "added-1", 8);
    store.followRoad({ ...plan });
    store.skipStop("added-1");
    expect(useRouteStore.getState().tripPlan?.stops.map((row) => row.id)).toEqual(["a"]);
  });
});

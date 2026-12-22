import { beforeEach, describe, expect, it } from "vitest";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import { planWithoutStops, skipRisks } from "@/lib/trip/skip-stop";

const at = (time: string) => `2026-12-22T${time}:00.000Z`;

function stop(id: string, km: number, extra: Partial<PlanStop> = {}): PlanStop {
  return {
    id,
    kinds: ["rest"],
    title: id,
    reason: "",
    distance_from_start_km: km,
    driving_min: km,
    eta: at("10:00"),
    optional: false,
    dwell_min: 15,
    advice: null,
    flags: [],
    lodging_note: null,
    coords: { lng: 23, lat: 42 },
    ...extra,
  } as PlanStop;
}

// 1000 km at 60 km/h of plan speed 60 (1 km = 1 minute), so numbers read easily.
const plan = {
  generated_at: at("06:00"),
  depart_at: at("06:00"),
  vehicle: { capacity: 50, consumption_per_100: 10, level: 0.8, reserve: 0.1, energy: "fuel" },
  preferences: { break_every_min: 120, with_children: false, children_ages: [], break_exact: true },
  route: {
    distance_km: 1000,
    duration_min: 1000,
    total_min: 1000,
    breaks_min: 45,
    arrive_at: "2026-12-23T07:00:00.000Z",
    origin: { label: "A" },
    destination: { label: "B", lng: 25, lat: 42 },
    geometry: { type: "LineString", coordinates: [[23, 42], [25, 42]] },
  },
  stops: [
    stop("coffee", 110, { eta: at("07:50") }),
    stop("fuel", 220, { kinds: ["fuel"], eta: at("09:55") }),
    stop("sight", 230, { kinds: ["sight"], optional: true, eta: at("10:10") }),
    stop("lunch", 330, { eta: at("12:00") }),
    stop("night", 600, {
      kinds: ["overnight"],
      eta: at("20:00"),
      dwell_min: 0,
      sleep_min: 540,
      wake_time_zone: "UTC",
      reason: "Wake at 05:00",
      lodging_note: "Hotel nearby",
    }),
    stop("fuel2", 640, { kinds: ["fuel"], eta: "2026-12-23T05:40:00.000Z" }),
  ],
  food_spots: [{ id: "f", distance_from_start_km: 400, eta: at("13:20") }],
  weather: {
    warnings: [],
    segments: [
      { distance_from_start_km: 50, eta: at("07:00") },
      { distance_from_start_km: 700, eta: "2026-12-23T06:55:00.000Z" },
    ],
  },
  costs: {
    round_trip: true,
    travelers: { adults: 2, children: 0 },
    lines: [
      { id: "fuel", eur: 100, low: 90, high: 110, detail: {} },
      { id: "lodging", eur: 140, low: 105, high: 182, detail: { nights: 2, rooms: 1 } },
      { id: "coffee", eur: 40, low: 28, high: 52, detail: { stops: 8 } },
    ],
    total_eur: 280,
    total_low: 223,
    total_high: 344,
    per_person_eur: 140,
  },
} as unknown as TripPlannerResult;

describe("planWithoutStops", () => {
  it("is the same plan when nothing is refused", () => {
    expect(planWithoutStops(plan, [])).toBe(plan);
    expect(planWithoutStops(plan, ["nope"])).toBe(plan);
  });

  it("drops the stop and moves the times after it earlier", () => {
    const next = planWithoutStops(plan, ["coffee"]);
    expect(next.stops.map((s) => s.id)).toEqual(["fuel", "sight", "lunch", "night", "fuel2"]);
    expect(next.stops[0]!.eta).toBe(at("09:40"));
    expect(next.food_spots![0]!.eta).toBe(at("13:05"));
    expect(next.weather.segments[0]!.eta).toBe(at("07:00"));
    expect(next.route.breaks_min).toBe(30);
  });

  it("lets a night that stays take the saved minutes up again", () => {
    const next = planWithoutStops(plan, ["coffee"]);
    const night = next.stops.find((s) => s.id === "night")!;
    expect(night.eta).toBe(at("19:45"));
    // Awake at 05:00 as before, so everything after the night is unchanged.
    expect(night.sleep_min).toBe(555);
    expect(night.reason).toBe("Hotel nearby");
    expect(next.stops.at(-1)!.eta).toBe(plan.stops.at(-1)!.eta);
    expect(next.route.arrive_at).toBe(plan.route.arrive_at);
  });

  it("arrives hours earlier without the night, and drops forecasts for another time", () => {
    const next = planWithoutStops(plan, ["night"]);
    expect(next.route.arrive_at).toBe(at("22:00"));
    expect(next.weather.segments.map((s) => s.distance_from_start_km)).toEqual([50]);
    expect(next.costs!.lines.map((l) => l.id)).toEqual(["fuel", "coffee"]);
    expect(next.costs!.total_eur).toBe(140);
    expect(next.costs!.per_person_eur).toBe(70);
  });

  it("costs less coffee, there and back", () => {
    const next = planWithoutStops(plan, ["coffee", "lunch"]);
    expect(next.costs!.lines.find((l) => l.id === "coffee")).toMatchObject({
      eur: 20,
      detail: { stops: 4 },
    });
  });

  it("does not change the times for an optional sight", () => {
    const next = planWithoutStops(plan, ["sight"]);
    expect(next.route.arrive_at).toBe(plan.route.arrive_at);
    expect(next.stops.find((s) => s.id === "lunch")!.eta).toBe(at("12:00"));
  });
});

describe("skipRisks", () => {
  it("says how far the tank goes and where the next fuel is", () => {
    // 80% down to 10% of 50 l at 10 l/100 km = 350 km from the start.
    expect(skipRisks(plan, "fuel", 100)).toContainEqual({
      kind: "fuel",
      reachKm: 250,
      nextKm: 540,
      last: false,
    });
    expect(skipRisks(planWithoutStops(plan, ["fuel2"]), "fuel", 0)).toContainEqual({
      kind: "fuel",
      reachKm: 350,
      nextKm: 1000,
      last: true,
    });
  });

  it("counts what was driven before a new road", () => {
    const rerouted = {
      ...plan,
      route: { ...plan.route, fuel_carry: { km: 100, level: 1 } },
    } as TripPlannerResult;
    // A full tank gives 450 km, 100 of them are gone.
    expect(skipRisks(rerouted, "fuel")[0]).toMatchObject({ kind: "fuel", reachKm: 350 });
  });

  it("warns about a long stretch without a break only when it is one", () => {
    expect(skipRisks(plan, "coffee")).toEqual([{ kind: "rest", stretchMin: 220, everyMin: 120 }]);
    const close = { ...plan, stops: [stop("a", 60), stop("b", 120), stop("c", 180)] };
    expect(skipRisks({ ...close, route: { ...plan.route, distance_km: 250, duration_min: 250 } }, "b")).toEqual([]);
  });

  it("always warns about a night, and about a lorry's breaks", () => {
    expect(skipRisks(plan, "night")).toEqual([{ kind: "night", stretchMin: 1000 }]);
    const truck = { ...plan, truck: { weight_t: 40 } } as unknown as TripPlannerResult;
    expect(skipRisks(truck, "night").map((r) => r.kind)).toEqual(["night", "truck"]);
    expect(skipRisks(truck, "lunch").map((r) => r.kind)).toEqual(["truck"]);
    expect(skipRisks(truck, "coffee")).toEqual([]);
  });

  it("has nothing to say about an optional sight", () => {
    expect(skipRisks(plan, "sight")).toEqual([]);
  });
});

describe("the route store", () => {
  beforeEach(() => useRouteStore.getState().clearRoute());

  it("refuses stops one by one and puts them back exactly", () => {
    const store = useRouteStore.getState;
    store().setTripPlan(plan);
    store().skipStop("coffee");
    store().skipStop("night");
    expect(store().tripPlan!.stops.map((s) => s.id)).toEqual(["fuel", "sight", "lunch", "fuel2"]);
    store().restoreStop("coffee");
    expect(store().skippedIds).toEqual(["night"]);
    expect(store().tripPlan).toEqual(planWithoutStops(plan, ["night"]));
    store().restoreStop("night");
    expect(store().tripPlan).toBe(plan);
    expect(store().skipBase).toBeNull();
    expect(store().skipRevision).toBe(4);
  });

  it("keeps a flag given while a stop is refused, and starts afresh with a new plan", () => {
    const store = useRouteStore.getState;
    store().setTripPlan(plan);
    store().skipStop("coffee");
    store().addLocalFlag("fuel", { flag: "clean", weight: 1 });
    store().restoreStop("coffee");
    expect(store().tripPlan!.stops.find((s) => s.id === "fuel")!.flags).toHaveLength(1);
    store().skipStop("coffee");
    store().setTripPlan({ ...plan });
    expect(store().skippedIds).toEqual([]);
    expect(store().skipBase).toBeNull();
  });
});

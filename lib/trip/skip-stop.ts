import { minutesSince } from "@/lib/trip/pace";
import type { PlanCosts } from "@/lib/costs/estimate";
import { wakeAt } from "@/lib/planner/breaks";
import { buildDriverPlan } from "@/lib/planner/driver-plan";
import { effectiveBreakEveryMin } from "@/lib/planner/preferences";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";

/**
 * Refusing a stop of the plan. The stop leaves `plan.stops`, so the map, the
 * next-stop card, the reroute target, the notices, the maps handoff and the
 * push schedule all go on without it, and the times after it move earlier.
 * Everything is worked out again from the untouched plan (`base`), so putting
 * a stop back gives exactly the plan there was.
 */

/** A forecast made for a time this far from the new one says nothing. */
const FORECAST_SLACK_MIN = 90;
/** A driving stretch may run this much past the chosen break before it is a warning. */
const REST_GRACE = 1.1;
/** Regulation (EC) No 561/2006: a break after four and a half hours. */
const TRUCK_STRETCH_MIN = 270;

export type SkipRisk =
  | { kind: "fuel" | "charge"; reachKm: number; nextKm: number; last: boolean }
  | { kind: "rest"; stretchMin: number; everyMin: number }
  | { kind: "night"; stretchMin: number }
  | { kind: "truck" };

const isReal = (stop: PlanStop) => !stop.optional && !stop.kinds.includes("sight");
const hasEnergy = (stop: PlanStop) =>
  stop.kinds.includes("fuel") || stop.kinds.includes("charge");
const byRoad = (a: PlanStop, b: PlanStop) =>
  a.distance_from_start_km - b.distance_from_start_km;

/** What refusing this stop means for the driver; empty when nothing speaks against it. */
export function skipRisks(
  plan: TripPlannerResult,
  stopId: string,
  /** Road kilometres already driven; the numbers are counted from there. */
  alongKm = 0
): SkipRisk[] {
  const stop = plan.stops.find((item) => item.id === stopId);
  if (!stop || !isReal(stop)) return [];
  const route = plan.route;
  const at = stop.distance_from_start_km;
  const others = plan.stops.filter((item) => item.id !== stopId && isReal(item)).sort(byRoad);
  const before = (test: (item: PlanStop) => boolean) =>
    others.filter((item) => item.distance_from_start_km <= at && test(item)).at(-1) ?? null;
  const after = (test: (item: PlanStop) => boolean) =>
    others.find((item) => item.distance_from_start_km > at && test(item)) ?? null;
  const since = (
    stopBefore: PlanStop | null,
    toKm: number,
    carry: { min?: number; km?: number }
  ) =>
    Math.round(
      minutesSince(route, stopBefore?.distance_from_start_km ?? null, toKm, carry.min, carry.km)
    );
  const risks: SkipRisk[] = [];

  if (hasEnergy(stop)) {
    const vehicle = plan.vehicle;
    const kmPerFull = (vehicle.capacity * 100) / Math.max(vehicle.consumption_per_100, 0.1);
    const lastFill = before(hasEnergy);
    const level = lastFill ? 1 : (route.fuel_carry?.level ?? vehicle.level);
    const filledAtKm = lastFill
      ? lastFill.distance_from_start_km
      : -(route.fuel_carry?.km ?? 0);
    const reserveAtKm = filledAtKm + Math.max(0, level - vehicle.reserve) * kmPerFull;
    const nextFill = after(hasEnergy);
    const neededKm = nextFill ? nextFill.distance_from_start_km : route.distance_km;
    if (neededKm > reserveAtKm) {
      risks.push({
        kind: stop.kinds.includes("charge") ? "charge" : "fuel",
        reachKm: Math.max(0, Math.round(reserveAtKm - alongKm)),
        nextKm: Math.max(0, Math.round(neededKm - alongKm)),
        last: nextFill == null,
      });
    }
  }

  const overnight = (item: PlanStop) => item.kinds.includes("overnight");
  const nextAnyKm = after(() => true)?.distance_from_start_km ?? route.distance_km;
  const stretchMin = since(before(() => true), nextAnyKm, {
    min: route.rest_carry_min,
    km: route.rest_carry_km,
  });

  if (overnight(stop)) {
    const toKm = after(overnight)?.distance_from_start_km ?? route.distance_km;
    risks.push({
      kind: "night",
      stretchMin: since(before(overnight), toKm, {
        min: route.day_carry_min,
        km: route.day_carry_km,
      }),
    });
  } else if (!plan.truck) {
    const everyMin = effectiveBreakEveryMin(plan.preferences);
    if (stretchMin > everyMin * REST_GRACE) {
      risks.push({ kind: "rest", stretchMin, everyMin });
    }
  }
  if (plan.truck && (overnight(stop) || stretchMin > TRUCK_STRETCH_MIN)) {
    risks.push({ kind: "truck" });
  }
  return risks;
}

const addMin = (iso: string, minutes: number) => {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? new Date(at + minutes * 60_000).toISOString() : iso;
};

/** The plan without the refused stops. The same object when none is refused. */
export function planWithoutStops(
  base: TripPlannerResult,
  ids: readonly string[]
): TripPlannerResult {
  const refused = base.stops.filter((stop) => ids.includes(stop.id));
  if (refused.length === 0) return base;

  // Walk the trip in road order. `shiftMin` (zero or negative) is how much
  // earlier the driver is than planned; a night that stays takes it up again.
  let shiftMin = 0;
  let savedBreakMin = 0;
  const shifts: Array<{ km: number; shiftMin: number }> = [];
  const moved = new Map<string, PlanStop>();
  for (const stop of [...base.stops].sort(byRoad)) {
    const sleep = stop.sleep_min ?? 0;
    if (ids.includes(stop.id)) {
      if (isReal(stop)) {
        shiftMin -= (stop.dwell_min ?? 0) + sleep;
        savedBreakMin += stop.dwell_min ?? 0;
      }
    } else if (shiftMin !== 0) {
      const eta = addMin(stop.eta, shiftMin);
      if (sleep > 0 && !base.truck) {
        const wake = wakeAt(new Date(eta), stop.wake_time_zone ?? undefined);
        const newSleep = Math.max(0, Math.round((wake.getTime() - Date.parse(eta)) / 60_000));
        shiftMin += newSleep - sleep;
        // The planned text names the old wake-up time; the sheet shows the new one.
        moved.set(stop.id, {
          ...stop,
          eta,
          sleep_min: newSleep,
          reason: stop.lodging_note ?? "",
        });
      } else {
        moved.set(stop.id, { ...stop, eta });
      }
    }
    shifts.push({ km: stop.distance_from_start_km, shiftMin });
  }
  const shiftAt = (km: number) => {
    let shift = 0;
    for (const item of shifts) if (item.km < km) shift = item.shiftMin;
    return shift;
  };

  const stops = base.stops
    .filter((stop) => !ids.includes(stop.id))
    .map((stop) => moved.get(stop.id) ?? stop);
  const route = {
    ...base.route,
    ...(base.route.arrive_at ? { arrive_at: addMin(base.route.arrive_at, shiftMin) } : {}),
    ...(base.route.breaks_min != null
      ? { breaks_min: Math.max(0, base.route.breaks_min - savedBreakMin) }
      : {}),
  };

  let recommended: TripPlannerResult["recommended_fuel"] = null;
  for (const stop of stops) {
    if (!stop.advice) continue;
    if (!recommended || stop.advice.est_savings_eur > recommended.advice.est_savings_eur) {
      recommended = { stop_id: stop.id, advice: stop.advice };
    }
  }

  return {
    ...base,
    stops,
    route,
    recommended_fuel: recommended,
    ...(base.food_spots
      ? {
          food_spots: base.food_spots.map((spot) => ({
            ...spot,
            eta: addMin(spot.eta, shiftAt(spot.distance_from_start_km)),
          })),
        }
      : {}),
    weather: {
      ...base.weather,
      segments: base.weather.segments.flatMap((segment) => {
        const shift = shiftAt(segment.distance_from_start_km);
        if (Math.abs(shift) > FORECAST_SLACK_MIN) return [];
        return [{ ...segment, eta: addMin(segment.eta, shift) }];
      }),
    },
    ...(base.costs ? { costs: costsWithout(base.costs, refused) } : {}),
    // After a reroute the stops' driving minutes still count from the old start.
    ...(base.driver_plan && !base.route.reroute_count
      ? {
          driver_plan: buildDriverPlan({
            drivers: base.driver_plan.drivers,
            stops,
            startLabel: route.origin.label,
            startEta: base.depart_at,
            endLabel: route.destination.label,
            endEta: route.arrive_at ?? addMin(base.depart_at, route.total_min),
            totalKm: route.distance_km,
            totalDrivingMin: route.duration_min,
            stintMin: base.driver_plan.stint_min,
          }),
        }
      : {}),
  };
}

/** The estimate without the nights and coffee stops that no longer happen. */
export function costsWithout(costs: PlanCosts, refused: PlanStop[]): PlanCosts {
  const ways = costs.round_trip ? 2 : 1;
  const nights = refused.filter((stop) => stop.kinds.includes("overnight")).length * ways;
  const breaks =
    refused.filter(
      (stop) => !stop.kinds.includes("overnight") && !stop.kinds.includes("sight")
    ).length * ways;
  const lines = costs.lines.flatMap((line) => {
    const key = line.id === "lodging" ? "nights" : line.id === "coffee" ? "stops" : null;
    const less = key === "nights" ? nights : breaks;
    const count = key ? line.detail[key] : null;
    if (!key || less === 0 || typeof count !== "number" || count <= 0) return [line];
    const left = Math.max(0, count - less);
    if (left === 0) return [];
    const part = (value: number | null) =>
      value == null ? null : Math.round((value * left) / count);
    return [
      {
        ...line,
        eur: part(line.eur),
        low: part(line.low),
        high: part(line.high),
        detail: { ...line.detail, [key]: left },
      },
    ];
  });
  const sum = (pick: (line: (typeof lines)[number]) => number | null) =>
    Math.round(lines.reduce((total, line) => total + (line.eur == null ? 0 : (pick(line) ?? line.eur)), 0));
  const total = sum((line) => line.eur);
  const people = Math.max(1, costs.travelers.adults + costs.travelers.children);
  return {
    ...costs,
    lines,
    total_eur: total,
    total_low: sum((line) => line.low),
    total_high: sum((line) => line.high),
    per_person_eur: Math.round(total / people),
  };
}

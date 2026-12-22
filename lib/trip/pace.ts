import type { TripPlannerResult } from "@/lib/planner/types";
import type { RouteManeuver } from "@/types/route.types";
import { locateOnTrack, routeTrack } from "@/lib/trip/route-track";

/**
 * Driving minutes along the planned road. The road's own turn list says how
 * long each piece takes, so the last kilometres through a town are not timed
 * at the motorway average (and the other way round).
 */
export type Pace = Array<readonly [km: number, min: number]>;

type PacedRoute = Pick<
  TripPlannerResult["route"],
  "distance_km" | "duration_min" | "maneuvers" | "pace"
>;

/** The turn list must describe the whole road, or the average is fairer. */
const COVERS_SHARE = 0.1;

export function buildPace(
  distanceKm: number,
  durationMin: number,
  maneuvers: readonly RouteManeuver[] | undefined
): Pace {
  const km = Math.max(0, distanceKm);
  const min = Math.max(0, durationMin);
  const even: Pace = [[0, 0], [km, min]];
  const rows = (maneuvers ?? []).filter((row) => row.distance_m > 0 && row.duration_s > 0);
  if (rows.length < 2 || km <= 0 || min <= 0) return even;
  const sumKm = rows.reduce((sum, row) => sum + row.distance_m, 0) / 1000;
  const sumMin = rows.reduce((sum, row) => sum + row.duration_s, 0) / 60;
  if (Math.abs(sumKm - km) > Math.max(1, km * COVERS_SHARE)) return even;
  const pace: Array<readonly [number, number]> = [[0, 0]];
  let atKm = 0;
  let atMin = 0;
  for (const row of rows) {
    atKm += (row.distance_m / 1000) * (km / sumKm);
    atMin += (row.duration_s / 60) * (min / sumMin);
    pace.push([atKm, atMin]);
  }
  return pace;
}

const cache = new WeakMap<object, Pace>();

export function paceOf(route: PacedRoute): Pace {
  const known = cache.get(route);
  if (known) return known;
  const pace =
    route.pace && route.pace.length >= 2
      ? route.pace
      : buildPace(route.distance_km, route.duration_min, route.maneuvers);
  cache.set(route, pace);
  return pace;
}

/** Minutes from the start of the road to a kilometre on it. */
export function minutesAt(pace: Pace, km: number): number {
  const last = pace.at(-1);
  if (!last || km <= 0) return 0;
  if (km >= last[0]) return last[1];
  let lo = 0;
  let hi = pace.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (pace[mid]![0] <= km) lo = mid;
    else hi = mid;
  }
  const [fromKm, fromMin] = pace[lo]!;
  const [toKm, toMin] = pace[hi]!;
  return toKm > fromKm
    ? fromMin + ((toMin - fromMin) * (km - fromKm)) / (toKm - fromKm)
    : toMin;
}

/** Driving minutes between two kilometres of the road. */
export function minutesBetween(route: PacedRoute, fromKm: number, toKm: number): number {
  const pace = paceOf(route);
  return Math.max(0, minutesAt(pace, toKm) - minutesAt(pace, fromKm));
}

/**
 * Minutes at the wheel since a kilometre of this road, or (null) since the
 * last rest before it, whose driving a new road brought along.
 */
export function minutesSince(
  route: PacedRoute,
  sinceKm: number | null,
  alongKm: number,
  carryMin: number | undefined,
  carryKm: number | undefined
): number {
  if (sinceKm != null) return minutesBetween(route, sinceKm, alongKm);
  const averageKmh = Math.max(20, route.distance_km / Math.max(1 / 60, route.duration_min / 60));
  const before = carryMin ?? ((carryKm ?? 0) / averageKmh) * 60;
  return before + minutesBetween(route, 0, alongKm);
}

/** The road after `fromKm`, counted from there and moved to begin at `atKm` / `atMin`. */
export function paceTail(pace: Pace, fromKm: number, atKm: number, atMin: number): Pace {
  const base = minutesAt(pace, fromKm);
  return pace
    .filter(([km]) => km > fromKm)
    .map(([km, min]) => [atKm + km - fromKm, atMin + min - base] as const);
}

/** Closer behind than this, the driver is at the stop, not past it. */
const AT_STOP_KM = 0.4;
const BORDER_ON_ROAD_KM = 1;

const borderKm = new WeakMap<object, number | null>();

/** Road kilometre of the planned crossing; null when this road does not pass it. */
function chosenBorderKm(plan: TripPlannerResult): number | null {
  const known = borderKm.get(plan.route);
  if (known !== undefined) return known;
  const chosen = plan.border?.chosen;
  const line = plan.route.geometry.coordinates as unknown as Array<[number, number]>;
  let km: number | null = null;
  if (chosen?.coords && line.length >= 2) {
    const at = locateOnTrack(routeTrack(line, Math.max(1, plan.route.distance_km)), chosen.coords);
    if (at.distanceKm <= BORDER_ON_ROAD_KM) km = at.alongKm;
  }
  borderKm.set(plan.route, km);
  return km;
}

/**
 * When the driver reaches a kilometre of the road: the driving from here plus
 * the time planned at the stops and the border in between.
 */
export function etaAtKm(
  plan: TripPlannerResult,
  alongKm: number,
  toKm: number,
  nowMs: number
): number {
  let minutes = minutesBetween(plan.route, alongKm, toKm);
  for (const stop of plan.stops) {
    if (stop.optional || stop.kinds.includes("sight")) continue;
    const at = stop.distance_from_start_km;
    if (at <= alongKm + AT_STOP_KM || at >= toKm - 0.001) continue;
    minutes += (stop.dwell_min ?? 0) + (stop.sleep_min ?? 0);
  }
  const border = chosenBorderKm(plan);
  if (border != null && border > alongKm && border < toKm) {
    minutes += plan.border.chosen?.wait?.minutes ?? 0;
  }
  return nowMs + minutes * 60_000;
}

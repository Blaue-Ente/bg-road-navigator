import { lastBreak } from "@/lib/trip/pause";
import { indexAtKm, locateOnTrack, routeTrack } from "@/lib/trip/route-track";
import { buildPace, minutesBetween, minutesSince, paceOf, paceTail } from "@/lib/trip/pace";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import type { GeoPoint, RouteManeuver } from "@/types/route.types";

/**
 * How far off the line counts as having left it: tighter in town, where the
 * next street is close, wider on a motorway. Never tighter than 2.5 times the
 * GPS error.
 */
export function offLimitM(speedMps: number | null, accuracyM: number | null): number {
  const speed = speedMps ?? 14;
  const base = speed >= 22 ? 80 : speed >= 14 ? 60 : 45;
  return Math.max(base, (accuracyM ?? 0) * 2.5);
}

/** Closer than this share of the limit and the driver is back on the line. */
const BACK_ON_SHARE = 0.6;
/** Off the line for this many fixes and this long before a new road is asked for. */
export const REROUTE_MIN_FIXES = 3;
export const REROUTE_MIN_MS = 6_000;
/** Heading clearly away from the road, or far from it: less waiting. */
export const REROUTE_SURE_FIXES = 2;
export const REROUTE_SURE_MS = 3_000;
const TURNED_AWAY_DEG = 45;
const FAR_OFF_M = 300;
/** Pause after a new road; after a failure it doubles up to the longest. */
export const REROUTE_COOLDOWN_MS = 12_000;
export const REROUTE_RETRY_MS = 15_000;
const REROUTE_RETRY_MAX_MS = 60_000;
/** A fix less precise than this says nothing either way. */
const UNRELIABLE_ACCURACY_M = 150;
/** This close to the end of the trip nothing is replanned. */
const NEAR_END_KM = 0.5;
/** Slower than this is parking or a queue, not another road. */
const MOVING_MPS = 1.5;
/** Around a planned stop the driver is pulling in, not getting lost. */
const AT_STOP_M = 400;

export type RerouteDecision = "on" | "watching" | "reroute" | "waiting";

export interface RerouteObservation {
  offRouteM: number;
  accuracyM?: number | null;
  atMs: number;
  remainingKm: number;
  speedMps?: number | null;
  /** Angle between the travel direction and the planned road, 0 to 180. */
  headingOffDeg?: number | null;
  /** Straight distance to the nearest planned stop. */
  nearStopM?: number | null;
}

/**
 * Decides when the driver has really left the planned road: some fixes in a
 * row, for a few seconds, clearly off the line, while moving. One stray fix or
 * a GPS jump in a tunnel does not trigger anything, and requests are spaced out.
 */
export class RerouteWatch {
  private offSince: number | null = null;
  private offFixes = 0;
  private blockedUntil = 0;
  private failures = 0;
  private pending = false;

  observe(input: RerouteObservation): RerouteDecision {
    const accuracy = input.accuracyM ?? 0;
    if (accuracy > UNRELIABLE_ACCURACY_M) {
      return this.offSince == null ? "on" : "watching";
    }
    const speed = input.speedMps ?? null;
    const limit = offLimitM(speed, accuracy);
    if (input.offRouteM <= limit * BACK_ON_SHARE) {
      this.offSince = null;
      this.offFixes = 0;
      return "on";
    }
    if (input.offRouteM < limit) {
      return this.offSince == null ? "on" : "watching";
    }
    if (this.offSince == null) this.offSince = input.atMs;
    this.offFixes += 1;
    if (input.remainingKm <= NEAR_END_KM) return "watching";
    if (this.pending || input.atMs < this.blockedUntil) return "waiting";
    if (speed != null && speed < MOVING_MPS) return "watching";
    if (
      input.nearStopM != null &&
      input.nearStopM < AT_STOP_M &&
      input.offRouteM < AT_STOP_M
    ) {
      return "watching";
    }
    const sure =
      input.offRouteM >= FAR_OFF_M || (input.headingOffDeg ?? 0) >= TURNED_AWAY_DEG;
    if (
      this.offFixes >= (sure ? REROUTE_SURE_FIXES : REROUTE_MIN_FIXES) &&
      input.atMs - this.offSince >= (sure ? REROUTE_SURE_MS : REROUTE_MIN_MS)
    ) {
      this.pending = true;
      return "reroute";
    }
    return "watching";
  }

  /**
   * A new road is needed although the driver is on the line (they refused the
   * stop it leads to). True when the caller may ask for it now.
   */
  force(atMs: number): boolean {
    if (this.pending || (this.failures > 0 && atMs < this.blockedUntil)) return false;
    this.pending = true;
    return true;
  }

  /** Report how the request ended; the next one waits a while either way. */
  settle(success: boolean, atMs: number): void {
    this.pending = false;
    if (success) {
      this.failures = 0;
      this.blockedUntil = atMs + REROUTE_COOLDOWN_MS;
      this.offSince = null;
      this.offFixes = 0;
      return;
    }
    this.blockedUntil =
      atMs + Math.min(REROUTE_RETRY_MAX_MS, REROUTE_RETRY_MS * 2 ** this.failures);
    this.failures += 1;
  }

  /** The answer no longer fits (the plan changed meanwhile): no fault, no pause. */
  drop(): void {
    this.pending = false;
  }
}

/**
 * The road ahead was made for a stop the driver has since refused: the one it
 * leads to, or one they added, once that is the next on the road.
 */
export function targetRefused(plan: TripPlannerResult, alongKm = 0): boolean {
  const kept = (id: string) => plan.stops.some((stop) => stop.id === id);
  const id = plan.route.leads_to;
  if (id != null && !kept(id)) return true;
  const gone = (plan.route.added_stops ?? []).find((row) => row.km > alongKm && !kept(row.id));
  return gone != null && rerouteTarget(plan, alongKm).atKm > gone.km;
}

/** Where the new road leads: the next planned stop, or the destination. */
export function rerouteTarget(
  plan: TripPlannerResult,
  alongKm: number
): { point: GeoPoint; label: string; stop: PlanStop | null; atKm: number } {
  const next = plan.stops
    .filter((stop) => !stop.optional && !stop.kinds.includes("sight"))
    .filter((stop) => stop.distance_from_start_km > alongKm + 0.4)
    .sort((a, b) => a.distance_from_start_km - b.distance_from_start_km)[0];
  if (next) {
    return {
      point: next.coords,
      label: next.place_name ?? next.title,
      stop: next,
      atKm: next.distance_from_start_km,
    };
  }
  const end = plan.route.destination;
  return {
    point: { lng: end.lng, lat: end.lat },
    label: end.label,
    stop: null,
    atKm: plan.route.distance_km,
  };
}

export interface DetourRoute {
  geometry: GeoJSON.LineString;
  distance_km: number;
  duration_min: number;
  maneuvers?: RouteManeuver[];
}

const round1 = (km: number) => Math.round(km * 10) / 10;

/**
 * The rest of the trip from where the driver is: the new road to the next
 * planned stop (or the destination), then the planned road from there on.
 * Kilometres now count from here; stops already behind (or skipped by the new
 * road) leave the plan. The driving since the last rest carries over, so rest
 * and long-day notices still count from the real last stop.
 */
export function spliceDetour(input: {
  plan: TripPlannerResult;
  alongKm: number;
  detour: DetourRoute;
  /** `rejoin`: the new road comes back to the planned one at `atKm`, between stops. */
  target: { stop: PlanStop | null; atKm: number; rejoin?: boolean };
}): TripPlannerResult {
  const { plan, alongKm, detour, target } = input;
  const route = plan.route;
  const totalKm = Math.max(1, route.distance_km);
  const coords = route.geometry.coordinates as unknown as Array<[number, number]>;
  const track = routeTrack(coords, totalKm);
  const toTarget = target.stop != null || target.rejoin === true;
  const targetKm = Math.min(totalKm, target.atKm);
  const shift = detour.distance_km - targetKm;

  const tail = toTarget ? coords.slice(indexAtKm(track, targetKm) + 1) : [];
  const geometry: GeoJSON.LineString = {
    type: "LineString",
    coordinates: [...detour.geometry.coordinates, ...tail],
  };
  const tailKm = toTarget ? Math.max(0, totalKm - targetKm) : 0;
  const oldPace = paceOf(route);
  const tailMin = toTarget ? minutesBetween(route, targetKm, totalKm) : 0;
  const pace = [
    ...buildPace(detour.distance_km, detour.duration_min, detour.maneuvers),
    ...(toTarget ? paceTail(oldPace, targetKm, detour.distance_km, detour.duration_min) : []),
  ];

  // Turns on the planned road after the target stay; the detour brings its own.
  let hint: number | null = null;
  const tailManeuvers = toTarget
    ? (route.maneuvers ?? []).filter((maneuver) => {
        // Maneuvers come in road order, so each search starts near the last.
        const at = locateOnTrack(track, maneuver.coords, hint);
        hint = at.index;
        return at.alongKm > targetKm + 0.05;
      })
    : [];

  const real = (stop: PlanStop) => !stop.optional && !stop.kinds.includes("sight");
  const behind = plan.stops.filter(
    (stop) => real(stop) && stop.distance_from_start_km <= alongKm
  );
  const furthest = (stops: PlanStop[]) =>
    [...stops].sort((a, b) => a.distance_from_start_km - b.distance_from_start_km).at(-1) ?? null;
  const restPoint = lastBreak(plan, furthest(behind), alongKm, "rest");
  const lastRest = restPoint?.km ?? null;
  const nights = behind.filter((stop) => stop.kinds.includes("overnight"));
  const nightPoint = lastBreak(plan, furthest(nights), alongKm, "night");
  const lastNight = nightPoint?.km ?? null;
  const restCarry =
    lastRest != null ? alongKm - lastRest : alongKm + (route.rest_carry_km ?? 0);
  const dayCarry =
    lastNight != null ? alongKm - lastNight : alongKm + (route.day_carry_km ?? 0);
  // In minutes on the road they were driven on, not on the one that follows.
  const restCarryMin = minutesSince(route, lastRest, alongKm, route.rest_carry_min, route.rest_carry_km);
  const dayCarryMin = minutesSince(route, lastNight, alongKm, route.day_carry_min, route.day_carry_km);
  const fills = behind.filter(
    (stop) => stop.kinds.includes("fuel") || stop.kinds.includes("charge")
  );
  const fuelCarry = fills.length
    ? {
        km: round1(alongKm - Math.max(...fills.map((stop) => stop.distance_from_start_km))),
        level: 1,
      }
    : {
        km: round1(alongKm + (route.fuel_carry?.km ?? 0)),
        level: route.fuel_carry?.level ?? plan.vehicle?.level ?? 1,
      };

  const stops = plan.stops
    .filter((stop) => toTarget && stop.distance_from_start_km >= targetKm - 1e-6)
    .map((stop) => ({
      ...stop,
      distance_from_start_km: round1(stop.distance_from_start_km + shift),
    }));

  const addedStops = (route.added_stops ?? [])
    .filter((row) => stops.some((stop) => stop.id === row.id))
    .map((row) => ({ id: row.id, km: round1(row.km + shift) }));

  const weather = plan.weather
    ? {
        ...plan.weather,
        segments: plan.weather.segments
          .map((segment) => ({
            ...segment,
            distance_from_start_km: round1(
              segment.distance_from_start_km >= targetKm
                ? segment.distance_from_start_km + shift
                : segment.distance_from_start_km - alongKm
            ),
          }))
          .filter((segment) => segment.distance_from_start_km >= 0),
      }
    : plan.weather;

  return {
    ...plan,
    stops,
    weather,
    route: {
      ...route,
      distance_km: round1(detour.distance_km + tailKm),
      duration_min: Math.round(detour.duration_min + tailMin),
      geometry,
      maneuvers: [
        // Back on the planned road nothing is reached: it simply goes on.
        ...(detour.maneuvers ?? []).filter((turn) => !target.rejoin || turn.type !== "arrive"),
        ...tailManeuvers,
      ],
      rest_carry_km: round1(restCarry),
      day_carry_km: round1(dayCarry),
      rest_carry_min: Math.round(restCarryMin),
      day_carry_min: Math.round(dayCarryMin),
      rest_anchor: restPoint?.id ?? route.rest_anchor ?? null,
      day_anchor: nightPoint?.id ?? route.day_anchor ?? null,
      pace,
      reroute_count: (route.reroute_count ?? 0) + 1,
      fuel_carry: fuelCarry,
      leads_to: target.stop?.id ?? null,
      added_stops: addedStops,
      // Their kilometres were on the old road; what they ended is in the carry.
      pauses: undefined,
    },
  };
}

import { indexAtKm, locateOnTrack, routeTrack } from "@/lib/trip/route-track";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import type { GeoPoint, RouteManeuver } from "@/types/route.types";

/** Further from the line than this (or 2.5 times the GPS error) counts as off route. */
export const REROUTE_OFF_M = 300;
/** Closer than this and the driver is back on the line. */
export const BACK_ON_M = 120;
/** Off route for this many fixes and this long before a new road is asked for. */
export const REROUTE_MIN_FIXES = 3;
export const REROUTE_MIN_MS = 12_000;
/** Pause after a new road, and after a failed request. */
export const REROUTE_COOLDOWN_MS = 60_000;
export const REROUTE_RETRY_MS = 45_000;
/** A fix less precise than this says nothing either way. */
const UNRELIABLE_ACCURACY_M = 150;
/** This close to the end of the trip nothing is replanned. */
const NEAR_END_KM = 0.5;

export type RerouteDecision = "on" | "watching" | "reroute" | "waiting";

export interface RerouteObservation {
  offRouteM: number;
  accuracyM?: number | null;
  atMs: number;
  remainingKm: number;
}

/**
 * Decides when the driver has really left the planned road: several fixes in
 * a row, for some seconds, clearly off the line. One stray fix or a GPS jump
 * in a tunnel does not trigger anything, and requests are spaced out.
 */
export class RerouteWatch {
  private offSince: number | null = null;
  private offFixes = 0;
  private blockedUntil = 0;
  private pending = false;

  observe(input: RerouteObservation): RerouteDecision {
    const accuracy = input.accuracyM ?? 0;
    if (accuracy > UNRELIABLE_ACCURACY_M) {
      return this.offSince == null ? "on" : "watching";
    }
    if (input.offRouteM <= BACK_ON_M) {
      this.offSince = null;
      this.offFixes = 0;
      return "on";
    }
    const threshold = Math.max(REROUTE_OFF_M, accuracy * 2.5);
    if (input.offRouteM < threshold) {
      return this.offSince == null ? "on" : "watching";
    }
    if (this.offSince == null) this.offSince = input.atMs;
    this.offFixes += 1;
    if (input.remainingKm <= NEAR_END_KM) return "watching";
    if (this.pending || input.atMs < this.blockedUntil) return "waiting";
    if (
      this.offFixes >= REROUTE_MIN_FIXES &&
      input.atMs - this.offSince >= REROUTE_MIN_MS
    ) {
      this.pending = true;
      return "reroute";
    }
    return "watching";
  }

  /** Report how the request ended; the next one waits a while either way. */
  settle(success: boolean, atMs: number): void {
    this.pending = false;
    this.blockedUntil =
      atMs + (success ? REROUTE_COOLDOWN_MS : REROUTE_RETRY_MS);
    if (success) {
      this.offSince = null;
      this.offFixes = 0;
    }
  }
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
  target: { stop: PlanStop | null; atKm: number };
}): TripPlannerResult {
  const { plan, alongKm, detour, target } = input;
  const route = plan.route;
  const totalKm = Math.max(1, route.distance_km);
  const coords = route.geometry.coordinates as unknown as Array<[number, number]>;
  const track = routeTrack(coords, totalKm);
  const toTarget = target.stop != null;
  const targetKm = Math.min(totalKm, target.atKm);
  const shift = detour.distance_km - targetKm;

  const tail = toTarget ? coords.slice(indexAtKm(track, targetKm) + 1) : [];
  const geometry: GeoJSON.LineString = {
    type: "LineString",
    coordinates: [...detour.geometry.coordinates, ...tail],
  };
  const tailKm = toTarget ? Math.max(0, totalKm - targetKm) : 0;
  const tailMin = toTarget ? (route.duration_min * tailKm) / totalKm : 0;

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
  const lastRest = behind.length
    ? Math.max(...behind.map((stop) => stop.distance_from_start_km))
    : null;
  const nights = behind.filter((stop) => stop.kinds.includes("overnight"));
  const lastNight = nights.length
    ? Math.max(...nights.map((stop) => stop.distance_from_start_km))
    : null;
  const restCarry =
    lastRest != null ? alongKm - lastRest : alongKm + (route.rest_carry_km ?? 0);
  const dayCarry =
    lastNight != null ? alongKm - lastNight : alongKm + (route.day_carry_km ?? 0);

  const stops = plan.stops
    .filter((stop) => toTarget && stop.distance_from_start_km >= targetKm - 1e-6)
    .map((stop) => ({
      ...stop,
      distance_from_start_km: round1(stop.distance_from_start_km + shift),
    }));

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
      maneuvers: [...(detour.maneuvers ?? []), ...tailManeuvers],
      rest_carry_km: round1(restCarry),
      day_carry_km: round1(dayCarry),
      reroute_count: (route.reroute_count ?? 0) + 1,
    },
  };
}

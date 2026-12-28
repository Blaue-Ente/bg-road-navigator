import type { PlanStop, StopKind, TripPlannerResult } from "@/lib/planner/types";
import { borderKmOf, minutesBetween } from "@/lib/trip/pace";
import { spliceDetour, type DetourRoute } from "@/lib/trip/reroute";
import { indexAtKm, locateOnTrack, pointOnTrack, routeTrack, type RouteTrack } from "@/lib/trip/route-track";
import type { GeoPoint, RouteManeuver } from "@/types/route.types";

/**
 * A stop added while driving. The planned road stays as it is except around
 * the new point: it is left a little before it and taken up again a little
 * after, never past the next planned stop and never across the border the plan
 * chose, so one coffee does not change the whole trip.
 */

/** The planned road is left and taken up this far from the point, plus the way out to it. */
const MARGIN_KM = 4;
const MARGIN_SHARE = 1.5;
/** Nearer than this, the new road simply begins where the driver is. */
const FROM_HERE_KM = 2;
const BORDER_KM = 1;

const isReal = (stop: PlanStop) => !stop.optional && !stop.kinds.includes("sight");
const round1 = (km: number) => Math.round(km * 10) / 10;

export interface AddWindow {
  /** The driver's place on the road when this was worked out. */
  alongKm: number;
  /** Where the planned road is left; null: right from where the driver is. */
  leaveKm: number | null;
  leave: (GeoPoint & { bearing: number }) | null;
  /** Where it is taken up again; the end of the trip when `toEnd`. */
  backKm: number;
  back: GeoPoint;
  toEnd: boolean;
  /** Set when it is taken up at a planned stop. */
  backStop: PlanStop | null;
}

const lineOf = (plan: TripPlannerResult) =>
  plan.route.geometry.coordinates as unknown as Array<[number, number]>;

function trackOf(plan: TripPlannerResult): { track: RouteTrack; totalKm: number } {
  const totalKm = Math.max(1, plan.route.distance_km);
  return { track: routeTrack(lineOf(plan), totalKm), totalKm };
}

/** The kilometre of the road still ahead that is nearest to a point. */
export function nearestAhead(
  plan: TripPlannerResult,
  alongKm: number,
  point: GeoPoint
): { km: number; offKm: number } {
  const { track, totalKm } = trackOf(plan);
  const here = pointOnTrack(track, alongKm);
  const rest: Array<[number, number]> = [[here.lng, here.lat], ...track.coords.slice(here.index + 1).map((p) => [p[0]!, p[1]!] as [number, number])];
  const restKm = Math.max(0.1, totalKm - alongKm);
  const at = locateOnTrack(routeTrack(rest, restKm), point);
  return { km: Math.min(totalKm, alongKm + at.alongKm), offKm: at.distanceKm };
}

export function addWindow(plan: TripPlannerResult, alongKm: number, point: GeoPoint): AddWindow {
  const { track, totalKm } = trackOf(plan);
  const { km, offKm } = nearestAhead(plan, alongKm, point);
  const margin = MARGIN_KM + offKm * MARGIN_SHARE;
  const stops = plan.stops
    .filter((stop) => isReal(stop) && stop.distance_from_start_km > alongKm + 0.4)
    .sort((a, b) => a.distance_from_start_km - b.distance_from_start_km);
  const before = stops.filter((stop) => stop.distance_from_start_km <= km).at(-1);
  const after = stops.find((stop) => stop.distance_from_start_km > km) ?? null;
  const border = borderKmOf(plan);

  let leaveKm = Math.max(alongKm, before?.distance_from_start_km ?? 0, km - margin);
  if (border != null && border > alongKm && border < km) leaveKm = Math.max(leaveKm, Math.min(km, border + BORDER_KM));
  let backKm = Math.min(totalKm, km + margin, after?.distance_from_start_km ?? totalKm);
  if (border != null && border > km) backKm = Math.min(backKm, Math.max(km, border - BORDER_KM));

  const fromHere = before == null && leaveKm - alongKm < FROM_HERE_KM;
  const leave = pointOnTrack(track, leaveKm);
  const toEnd = backKm >= totalKm - 0.05;
  const backStop = !toEnd && after?.distance_from_start_km === backKm ? after : null;
  const end = plan.route.destination;
  const back = toEnd ? end : (backStop?.coords ?? pointOnTrack(track, backKm));
  return {
    alongKm,
    leaveKm: fromHere ? null : leaveKm,
    leave: fromHere ? null : { lng: leave.lng, lat: leave.lat, bearing: ((leave.bearing % 360) + 360) % 360 },
    backKm: toEnd ? totalKm : backKm,
    back: { lng: back.lng, lat: back.lat },
    toEnd,
    backStop,
  };
}

/** One turn list out of several: no "you have arrived" and "set off" in the middle. */
export function joinManeuvers(rows: readonly RouteManeuver[]): RouteManeuver[] {
  const out: RouteManeuver[] = [];
  rows.forEach((row, i) => {
    const middle = (row.type === "arrive" && i < rows.length - 1) || (row.type === "depart" && i > 0);
    const last = out.at(-1);
    if (middle && last) {
      out[out.length - 1] = {
        ...last,
        distance_m: last.distance_m + row.distance_m,
        duration_s: last.duration_s + row.duration_s,
      };
    } else out.push(row);
  });
  return out;
}

export function joinDetours(a: DetourRoute, b: DetourRoute): DetourRoute {
  return {
    geometry: {
      type: "LineString",
      coordinates: [...a.geometry.coordinates, ...b.geometry.coordinates.slice(1)],
    },
    distance_km: a.distance_km + b.distance_km,
    duration_min: a.duration_min + b.duration_min,
    maneuvers: joinManeuvers([...(a.maneuvers ?? []), ...(b.maneuvers ?? [])]),
  };
}

/** The planned road between two of its kilometres, with its turns. */
function pieceOf(plan: TripPlannerResult, fromKm: number, toKm: number): DetourRoute {
  const { track } = trackOf(plan);
  const from = pointOnTrack(track, fromKm);
  const to = pointOnTrack(track, toKm);
  const coordinates = [
    [from.lng, from.lat],
    ...track.coords.slice(from.index + 1, indexAtKm(track, toKm) + 1).map((p) => [p[0]!, p[1]!]),
    [to.lng, to.lat],
  ];
  let hint: number | null = null;
  const placed = (plan.route.maneuvers ?? []).map((row) => {
    const at = locateOnTrack(track, row.coords, hint);
    hint = at.index;
    return { row, km: at.alongKm };
  });
  const minutes = minutesBetween(plan.route, fromKm, toKm);
  const inside = placed.filter((item) => item.km > fromKm && item.km < toKm);
  const driving = placed.filter((item) => item.km <= fromKm).at(-1);
  const part = (row: RouteManeuver, startKm: number, endKm: number): RouteManeuver => ({
    ...row,
    distance_m: Math.round((endKm - startKm) * 1000),
    duration_s: Math.round(minutesBetween(plan.route, startKm, endKm) * 60),
  });
  const maneuvers = placed.length
    ? [
        part(
          { ...(driving ?? placed[0]!).row, type: "depart", modifier: undefined, coords: { lng: from.lng, lat: from.lat } },
          fromKm,
          inside[0]?.km ?? toKm
        ),
        ...inside.map((item, i) => part(item.row, item.km, inside[i + 1]?.km ?? toKm)),
      ]
    : [];
  return {
    geometry: { type: "LineString", coordinates },
    distance_km: toKm - fromKm,
    duration_min: minutes,
    maneuvers,
  };
}

export interface NewStop {
  id: string;
  title: string;
  /** Shown in the plan under the name. */
  reason: string;
  coords: GeoPoint;
  kind: Extract<StopKind, "rest" | "fuel" | "charge">;
  dwellMin: number;
}

const later = (iso: string, minutes: number) => {
  const at = Date.parse(iso);
  return Number.isFinite(at) ? new Date(at + minutes * 60_000).toISOString() : iso;
};

/**
 * The trip with the new stop: `detour` is the road from where the planned one
 * is left, through the point, to where it is taken up again. Kilometres count
 * from the driver, as after any new road.
 */
export function insertStop(input: {
  plan: TripPlannerResult;
  window: AddWindow;
  detour: DetourRoute;
  stop: NewStop;
  nowMs: number;
}): TripPlannerResult {
  const { plan, window, detour, stop, nowMs } = input;
  const { alongKm, leaveKm, backKm } = window;
  const clean = { ...detour, maneuvers: joinManeuvers(detour.maneuvers ?? []) };
  const head = leaveKm == null ? null : pieceOf(plan, alongKm, leaveKm);
  const headKm = head?.distance_km ?? 0;
  const next = spliceDetour({
    plan,
    alongKm,
    detour: head ? joinDetours(head, clean) : clean,
    target: { stop: window.backStop, atKm: backKm, rejoin: !window.toEnd },
  });

  const onDetour = locateOnTrack(
    routeTrack(detour.geometry.coordinates as unknown as Array<[number, number]>, Math.max(0.1, detour.distance_km)),
    stop.coords
  );
  const stopKm = round1(headKm + onDetour.alongKm);
  const extraMin =
    stop.dwellMin + detour.duration_min - minutesBetween(plan.route, leaveKm ?? alongKm, backKm);

  const inHead = leaveKm == null
    ? []
    : plan.stops
        .filter((row) => row.distance_from_start_km > alongKm && row.distance_from_start_km <= leaveKm + 1e-6)
        .map((row) => ({ ...row, distance_from_start_km: round1(row.distance_from_start_km - alongKm) }));
  const stay = inHead.filter(isReal).reduce((sum, row) => sum + (row.dwell_min ?? 0) + (row.sleep_min ?? 0), 0);
  const driveMin = minutesBetween(next.route, 0, stopKm);
  const added: PlanStop = {
    id: stop.id,
    kinds: [stop.kind],
    title: stop.title,
    reason: stop.reason,
    coords: stop.coords,
    distance_from_start_km: stopKm,
    driving_min: Math.round(driveMin),
    eta: new Date(nowMs + (driveMin + stay) * 60_000).toISOString(),
    detour_km: null,
    brand: null,
    place_name: stop.title,
    on_motorway_service: false,
    place_id: null,
    place_source: "calculated",
    price: null,
    advice: null,
    price_band: stop.kind === "fuel" ? "grey" : null,
    average_label_bg: null,
    price_label_bg: null,
    price_delta_label_bg: null,
    price_source_label_bg: null,
    flags: [],
    optional: false,
    price_note: stop.kind === "fuel" ? "price unknown" : null,
    ratings_available: null,
    lodging_note: null,
    stars: null,
    dwell_min: stop.dwellMin,
  };
  const after = next.stops.map((row) => ({ ...row, eta: later(row.eta, extraMin) }));
  const stops = [...inHead, added, ...after].sort(
    (a, b) => a.distance_from_start_km - b.distance_from_start_km
  );
  return {
    ...next,
    stops,
    route: {
      ...next.route,
      // The planned road goes on where the new one ends: nothing is reached there.
      maneuvers: joinManeuvers(next.route.maneuvers ?? []),
      total_min: Math.round(plan.route.total_min + extraMin),
      ...(plan.route.arrive_at ? { arrive_at: later(plan.route.arrive_at, extraMin) } : {}),
      leads_to: leaveKm == null ? stop.id : null,
      added_stops: [
        ...(plan.route.added_stops ?? [])
          .filter((row) => inHead.some((kept) => kept.id === row.id))
          .map((row) => ({ id: row.id, km: round1(row.km - alongKm) })),
        { id: stop.id, km: stopKm },
        ...(next.route.added_stops ?? []),
      ],
    },
  };
}

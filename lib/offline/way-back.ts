import { haversineKm } from "@/lib/geo/haversine";
import type { Locale } from "@/lib/i18n/locale";
import { getPlan, putPlan, type OfflinePlanRecord } from "@/lib/offline/db";
import { offlineRejoin, offlineRoad } from "@/lib/offline/find-road";
import { DRIVE_ID } from "@/lib/offline/open-trip";
import { wayBackPlan } from "@/lib/offline/pack-plan";
import type { TripPlannerResult } from "@/lib/planner/types";
import { borderThroughPoint } from "@/lib/planner/via-points";
import { joinManeuvers } from "@/lib/trip/add-stop";
import { borderKmOf } from "@/lib/trip/pace";
import { fetchRoad } from "@/lib/trip/fetch-road";
import { spliceDetour, type DetourRoute } from "@/lib/trip/reroute";
import { locateOnTrack, routeTrack } from "@/lib/trip/route-track";

interface Point {
  lng: number;
  lat: number;
}

/** A trip that ends where it began has no way back to offer. */
const SAME_PLACE_KM = 2;
/** Longer than the way there by this much, the direct road is asked for too. */
const LONGER = 1.05;
/** On the road already: nothing to lead the driver to. */
const ON_ROAD_KM = 0.05;
/** Farther from the road the driver is not there yet: it starts at its beginning. */
const NEAR_KM = 25;

export const hasWayBack = (plan: TripPlannerResult) =>
  haversineKm(plan.route.origin, plan.route.destination) > SAME_PLACE_KM;

/**
 * The road back as our server knows it, asked for while a trip is being saved:
 * the other direction has its own carriageway, turns and bans.
 */
export async function fetchWayBack(plan: TripPlannerResult, locale: Locale): Promise<DetourRoute | null> {
  if (!hasWayBack(plan)) return null;
  const { origin, destination } = plan.route;
  const border = plan.border.chosen;
  const ask = (points: Array<Point & { radius_m?: number }>) =>
    fetchRoad({ points, heading: null, locale, plan }).catch(() => null);
  const direct = [destination, origin];
  let road = border?.coords
    ? await ask([destination, borderThroughPoint(border.border_id, border.coords, plan.truck != null), origin])
    : await ask(direct);
  // An unlucky point at the post makes the road pass it, turn round and come back.
  if (
    border?.coords &&
    (!road ||
      road.distance_km > plan.route.distance_km * LONGER ||
      road.duration_min > plan.route.duration_min * LONGER)
  ) {
    const other = await ask(direct);
    if (other && (!road || other.duration_min < road.duration_min)) road = other;
  }
  return road && { ...road, maneuvers: joinManeuvers(road.maneuvers ?? []) };
}

export type WayBackProblem = "gone" | "truck" | "noRoad";

/** The saved road back; for a trip saved without one it is found on the kept map, once. */
async function roadBack(id: string, record: OfflinePlanRecord, locale: Locale): Promise<DetourRoute | null> {
  if (record.back) return record.back;
  const { origin, destination } = record.plan.route;
  const road = await offlineRoad(destination, origin, locale);
  if (road) await putPlan(id, { ...record, back: road }).catch(() => undefined);
  return road;
}

/**
 * Makes the way back of a saved trip ready to be opened as DRIVE_ID, from where
 * the driver is. Works without a connection. Null when it is ready.
 */
export async function prepareWayBack(input: {
  id: string;
  position: Point | null;
  locale: Locale;
  warning: string;
}): Promise<WayBackProblem | null> {
  const { id, position, locale, warning } = input;
  const record = await getPlan(id);
  if (!record) return "gone";
  const truck = record.plan.truck != null;
  // The kept map knows no heights and weights: a lorry gets only the saved road.
  if (truck && !record.back) return "truck";
  const road = await roadBack(id, record, locale);
  if (!road) return "noRoad";
  let plan = wayBackPlan({ plan: record.plan, road, locale, warning, now: new Date() });
  if (position && !truck) {
    const track = routeTrack(
      plan.route.geometry.coordinates as unknown as Array<[number, number]>,
      Math.max(1, plan.route.distance_km)
    );
    const at = locateOnTrack(track, position);
    if (at.distanceKm > ON_ROAD_KM && at.distanceKm < NEAR_KM) {
      const lead = await offlineRejoin({ plan, position, alongKm: at.alongKm, heading: null, locale });
      if (lead) {
        plan = spliceDetour({ plan, alongKm: at.alongKm, detour: lead.detour, target: lead.target });
        const total = plan.route.duration_min + (borderKmOf(plan) != null ? plan.border.chosen!.wait.minutes : 0);
        plan.route.total_min = total;
        plan.route.arrive_at = new Date(Date.parse(plan.depart_at) + total * 60_000).toISOString();
      }
    }
  }
  await putPlan(DRIVE_ID, { plan, via: [] });
  return null;
}

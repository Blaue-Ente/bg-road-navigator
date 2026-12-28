import { VectorTile } from "@mapbox/vector-tile";
import PbfReader from "pbf";
import type { Locale } from "@/lib/i18n/locale";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { getTile } from "@/lib/offline/db";
import { RoadGraph, searchRoad, type OfflinePath } from "@/lib/offline/roads";
import { houseInTile } from "@/lib/offline/places";
import { project, TILE_MAX_ZOOM } from "@/lib/offline/tiles";
import { toDetour } from "@/lib/offline/turns";
import { rerouteTarget, type DetourRoute } from "@/lib/trip/reroute";
import { minutesBetween } from "@/lib/trip/pace";
import { pointOnTrack, routeTrack } from "@/lib/trip/route-track";

/** Tiles read lately, decoded; a search and its street names use the same ones. */
const decoded = new Map<string, Promise<VectorTile | null>>();
const KEEP = 60;

export function readTile(x: number, y: number): Promise<VectorTile | null> {
  const key = `14/${x}/${y}`;
  const known = decoded.get(key);
  if (known) return known;
  const job = getTile(key)
    .then((data) => (data && data.byteLength ? new VectorTile(new PbfReader(new Uint8Array(data))) : null))
    .catch(() => null);
  decoded.set(key, job);
  if (decoded.size > KEEP) decoded.delete(decoded.keys().next().value!);
  return job;
}

/** A house number on a street, looked for in the tiles the street runs through. */
export async function findHouse(
  pieces: ReadonlyArray<Here>,
  street: string,
  number: string
): Promise<Here | null> {
  const tiles = new Map<string, { x: number; y: number }>();
  for (const piece of pieces) {
    const [x, y] = project(piece.lng, piece.lat, TILE_MAX_ZOOM).map(Math.floor);
    tiles.set(`${x}/${y}`, { x, y });
  }
  let best: { lng: number; lat: number; offM: number } | null = null;
  for (const at of [...tiles.values()].slice(0, 16)) {
    const tile = await readTile(at.x, at.y);
    const house = tile ? houseInTile(tile, at, street, number) : null;
    if (house && (!best || house.offM < best.offM)) best = house;
  }
  return best ? { lng: best.lng, lat: best.lat } : null;
}

const breathe = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

interface Here {
  lng: number;
  lat: number;
}

/** A road between two points on the downloaded map, or null. */
export async function offlineRoad(
  from: Here,
  to: Here,
  locale: Locale,
  heading: number | null = null
): Promise<DetourRoute | null> {
  const path = await searchRoad(new RoadGraph(readTile), from, to, { heading, pause: breathe });
  return path ? toDetour(path, locale, readTile) : null;
}

/** How far ahead on the planned road a driver may come back to it, in km. */
const REJOIN_KM = [1.5, 4, 9, 18, 30];
/** This close to the next stop (or the end) the road leads straight there. */
const STRAIGHT_KM = 5;
/** Farther than this nothing is searched in one go. */
const DIRECT_MAX_KM = 40;

export interface OfflineRejoin {
  detour: DetourRoute;
  target: { stop: PlanStop | null; atKm: number; rejoin: boolean };
}

/**
 * The way on for a driver who left the planned road with no connection: back
 * to it at the point ahead that gets them on soonest, never past the next
 * planned stop, or straight to that stop when it is near.
 */
export async function offlineRejoin(input: {
  plan: TripPlannerResult;
  position: Here;
  alongKm: number;
  heading: number | null;
  locale: Locale;
}): Promise<OfflineRejoin | null> {
  const { plan, position, alongKm, heading, locale } = input;
  const next = rerouteTarget(plan, alongKm);
  const coords = plan.route.geometry.coordinates as unknown as Array<[number, number]>;
  const track = routeTrack(coords, Math.max(1, plan.route.distance_km));
  const graph = new RoadGraph(readTile);

  const back: Array<{ path: OfflinePath; atKm: number; total: number }> = [];
  for (const ahead of REJOIN_KM) {
    const atKm = alongKm + ahead;
    if (atKm > next.atKm - 1) break;
    const point = pointOnTrack(track, atKm);
    const path = await searchRoad(graph, position, point, {
      heading,
      arriveHeading: ((point.bearing % 360) + 360) % 360,
      pause: breathe,
    });
    if (!path) continue;
    back.push({ path, atKm, total: path.duration_s / 60 + minutesBetween(plan.route, atKm, next.atKm) });
    // A farther point that is no better: the near one settles it.
    if (back.length > 1 && back.at(-1)!.total >= back.at(-2)!.total - 0.5) break;
  }
  const best = back.sort((a, b) => a.total - b.total)[0];
  const leftKm = next.atKm - alongKm;
  if (leftKm < STRAIGHT_KM || (!best && leftKm < DIRECT_MAX_KM)) {
    const path = await searchRoad(graph, position, next.point, { heading, pause: breathe });
    if (path && (!best || path.duration_s / 60 <= best.total)) {
      return {
        detour: await toDetour(path, locale, readTile),
        target: { stop: next.stop, atKm: next.atKm, rejoin: false },
      };
    }
  }
  if (!best) return null;
  return {
    detour: await toDetour(best.path, locale, readTile),
    target: { stop: null, atKm: best.atKm, rejoin: true },
  };
}

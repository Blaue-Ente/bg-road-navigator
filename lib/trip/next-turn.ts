import { haversineKm } from "@/lib/geo/haversine";
import { locateOnTrack, routeTrack } from "@/lib/trip/route-track";
import type { RouteManeuver } from "@/types/route.types";

export interface TurnPoint {
  maneuver: RouteManeuver;
  /** Road kilometres from the start where the turn happens. */
  atKm: number;
}

/** Types that do not need a driver's attention. */
const QUIET = new Set(["continue", "new name", "depart", "notification"]);

/** A road that keeps its name can still turn (OSRM calls that "continue left"). */
function quiet(maneuver: RouteManeuver): boolean {
  if (!QUIET.has(maneuver.type)) return false;
  const modifier = maneuver.modifier ?? "";
  return !(maneuver.type === "continue" && /^(sharp )?(left|right)$|^uturn$/.test(modifier));
}

/** A maneuver sits on a vertex of its own road; allow for rounding. */
const ON_VERTEX_KM = 0.005;

/**
 * Places every maneuver on the route once, so each position update is a cheap
 * lookup. Uses the same track as the driver's position (every vertex, none
 * skipped), so the distance to a turn is right to a few metres.
 */
export function placeManeuvers(
  maneuvers: RouteManeuver[],
  line: ReadonlyArray<readonly [number, number]>,
  roadKm: number
): TurnPoint[] {
  if (line.length < 2) return [];
  const track = routeTrack(line, roadKm);
  // They come in road order, so each is looked for from the one before: a road
  // that passes the same crossing twice keeps its turns apart.
  let from = 0;
  const place = (maneuver: RouteManeuver): number => {
    for (let i = from; i < line.length; i++) {
      const [lng, lat] = line[i]!;
      if (Math.abs(lat - maneuver.coords.lat) > 0.0001) continue;
      if (haversineKm({ lng, lat }, maneuver.coords) > ON_VERTEX_KM) continue;
      from = i;
      return Math.min(track.roadKm, track.cumKm[i]! * track.scale);
    }
    return locateOnTrack(track, maneuver.coords).alongKm;
  };
  return maneuvers
    .map((maneuver) => ({ maneuver, atKm: place(maneuver) }))
    .filter((turn) => !quiet(turn.maneuver))
    .sort((a, b) => a.atKm - b.atKm);
}

/** The next turn ahead of `alongKm`, and how far away it is. */
export function nextTurn(
  turns: TurnPoint[],
  alongKm: number
): { turn: TurnPoint; distanceM: number } | null {
  const ahead = turns.find((turn) => turn.atKm > alongKm + 0.02);
  if (!ahead) return null;
  return { turn: ahead, distanceM: Math.round((ahead.atKm - alongKm) * 1000) };
}

export type TurnArrow =
  | "left"
  | "right"
  | "straight"
  | "uturn"
  | "roundabout"
  | "arrive";

export function turnArrow(maneuver: RouteManeuver): TurnArrow {
  const type = maneuver.type;
  const modifier = maneuver.modifier ?? "";
  if (type === "arrive") return "arrive";
  if (type === "roundabout" || type === "rotary" || type === "exit roundabout") {
    return "roundabout";
  }
  if (modifier === "uturn") return "uturn";
  if (modifier.includes("left")) return "left";
  if (modifier.includes("right")) return "right";
  return "straight";
}

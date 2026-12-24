import { BORDER_CROSSINGS } from "@/lib/constants/border-crossings";
import type { ThroughPoint } from "@/lib/planner/via-route";
import type { GeoPoint } from "@/types/route.types";

/**
 * A border post is a wide place: two carriageways, booths and separate lorry
 * lanes. With an exact point the engine takes the nearest lane, and in the
 * other direction drives on, turns round and comes back. Within this many
 * metres it may take the lane that fits the direction and the vehicle.
 */
export const BORDER_POINT_RADIUS_M = 100;

type ViaPoint = GeoPoint & { radius_m?: number };

/** Border posts used as through points. */
export function borderPoints(coords: GeoPoint[]): ViaPoint[] {
  return coords.map((point) => ({ ...point, radius_m: BORDER_POINT_RADIUS_M }));
}

/**
 * The point a road through this crossing must pass. A lorry's own lane is met
 * exactly: with a radius the engine takes the car lane next to it.
 */
export function borderThroughPoint(id: string, coords: GeoPoint, truck: boolean): ViaPoint {
  const lane = truck ? BORDER_CROSSINGS.find((row) => row.id === id)?.truck_coords : undefined;
  return lane ?? borderPoints([coords])[0]!;
}

/** Progress of `point` along the straight origin → destination chord, 0–1. */
function chordProgress(origin: GeoPoint, destination: GeoPoint, point: GeoPoint): number {
  const dx = destination.lng - origin.lng;
  const dy = destination.lat - origin.lat;
  const len = dx * dx + dy * dy;
  if (len === 0) return 0;
  const t = ((point.lng - origin.lng) * dx + (point.lat - origin.lat) * dy) / len;
  if (t < 0) return 0;
  if (t > 1) return 1;
  return t;
}

/**
 * Origin, optional user vias, optional border, destination.
 * With no vias the border leg matches the previous three-point chain.
 */
export function routeThroughPoints(
  origin: GeoPoint,
  via: ViaPoint[],
  destination: GeoPoint,
  border?: ViaPoint
): ThroughPoint[] {
  const extras = [
    ...via.map((point) => ({ point, role: "through" as const })),
    ...(border ? [{ point: border, role: "through" as const }] : []),
  ].sort(
    (a, b) =>
      chordProgress(origin, destination, a.point) -
      chordProgress(origin, destination, b.point)
  );
  return [
    { lng: origin.lng, lat: origin.lat, role: "break" },
    ...extras.map((item) => ({
      lng: item.point.lng,
      lat: item.point.lat,
      role: item.role,
      ...(item.point.radius_m != null ? { radius_m: item.point.radius_m } : {}),
    })),
    { lng: destination.lng, lat: destination.lat, role: "break" },
  ];
}

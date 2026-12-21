/**
 * Which weigh stations to show a lorry driver. OpenStreetMap's weighbridge tag
 * covers farm, municipal and company scales too, so only two kinds are kept:
 * stations marked as road control (tagged as a weigh station, or run by a
 * toll, road or police authority) and, while a truck plan is shown, any
 * weighbridge right on the planned road (a scale on the carriageway is a
 * control point; a company's sits off it).
 */
export const NEAR_ROUTE_KM = 0.3;

const CELL_DEG = 0.01;
const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG = 111.32;

const cellKey = (lng: number, lat: number) =>
  `${Math.floor(lng / CELL_DEG)}:${Math.floor(lat / CELL_DEG)}`;

/**
 * Keeps the points within `maxKm` of the line. Segments are bucketed in a grid
 * of about 1 km, so a long route and many points stay quick.
 */
export function pointsNearLine<T extends { lng: number; lat: number }>(
  points: T[],
  line: ReadonlyArray<readonly [number, number]>,
  maxKm = NEAR_ROUTE_KM
): T[] {
  if (line.length < 2 || points.length === 0) return [];
  const grid = new Map<string, number[]>();
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, ay] = line[i]!;
    const [bx, by] = line[i + 1]!;
    // Every cell the segment passes through, sampled at half a cell.
    const steps = Math.max(
      1,
      Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) / (CELL_DEG / 2))
    );
    const seen = new Set<string>();
    for (let s = 0; s <= steps; s++) {
      const key = cellKey(ax + ((bx - ax) * s) / steps, ay + ((by - ay) * s) / steps);
      if (seen.has(key)) continue;
      seen.add(key);
      const list = grid.get(key);
      if (list) list.push(i);
      else grid.set(key, [i]);
    }
  }
  const max2 = maxKm * maxKm;
  return points.filter((point) => {
    const cx = Math.floor(point.lng / CELL_DEG);
    const cy = Math.floor(point.lat / CELL_DEG);
    const kx = Math.cos((point.lat * Math.PI) / 180) * KM_PER_DEG_LNG;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const i of grid.get(`${cx + dx}:${cy + dy}`) ?? []) {
          const [ax, ay] = line[i]!;
          const [bx, by] = line[i + 1]!;
          const px = (point.lng - ax) * kx;
          const py = (point.lat - ay) * KM_PER_DEG_LAT;
          const sx = (bx - ax) * kx;
          const sy = (by - ay) * KM_PER_DEG_LAT;
          const len2 = sx * sx + sy * sy;
          const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, (px * sx + py * sy) / len2));
          const dxk = px - sx * t;
          const dyk = py - sy * t;
          if (dxk * dxk + dyk * dyk <= max2) return true;
        }
      }
    }
    return false;
  });
}

/** Official stations always; others only when they sit on the planned road. */
export function stationsToShow<T extends { lng: number; lat: number; official: boolean }>(
  stations: T[],
  route: ReadonlyArray<readonly [number, number]> | null
): T[] {
  const official = stations.filter((station) => station.official);
  if (!route) return official;
  const onRoad = pointsNearLine(
    stations.filter((station) => !station.official),
    route
  );
  return [...official, ...onRoad];
}

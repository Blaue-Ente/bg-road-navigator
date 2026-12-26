import { haversineKm } from "@/lib/geo/haversine";
import { countryCodeAtPoint } from "@/lib/geo/countries-along-route";
import type { RoadHazard } from "@/lib/hazards/types";

/** About 300 m. Situations farther from the Bulgarian vertices stay off the plan. */
export const HAZARD_BUFFER_KM = 0.3;

/**
 * A whole stretch must lie this close to the route. The agency's lines and
 * OpenStreetMap agree within 20 m; the old road beside a motorway is farther.
 */
const SAME_ROAD_KM = 0.025;
/** ...for this long. A road that only crosses the route stays under it. */
const SHARED_KM = 0.6;
const STEP_KM = 0.02;

const SOFIA = { lng: 23.3219, lat: 42.6977 };

type Line = Array<[number, number]>;

/**
 * Notices that matter to one vehicle at one time: a lorry-only restriction is
 * nothing to a car, and works that start next month are nothing to today's trip.
 */
export function hazardsFor(
  hazards: RoadHazard[],
  trip: { from: number; to: number; weightT: number | null }
): RoadHazard[] {
  return hazards.filter((hazard) => {
    if (hazard.over_t !== undefined && !(trip.weightT !== null && trip.weightT > hazard.over_t)) {
      return false;
    }
    const start = hazard.valid_from ? Date.parse(hazard.valid_from) : Number.NaN;
    const end = hazard.valid_until ? Date.parse(hazard.valid_until) : Number.NaN;
    return !(start > trip.to) && !(end <= trip.from);
  });
}

/**
 * Contiguous runs of vertices that fall inside Bulgaria.
 * A vertex abroad ends the run, so a hazard near Munich is not matched
 * against the Sofia–Plovdiv chord of the same line.
 */
export function bulgarianSegments(
  line: Line,
  countryAt: (lng: number, lat: number) => string | null = countryCodeAtPoint
): Line[] {
  const segments: Line[] = [];
  let current: Line = [];
  for (const point of line) {
    if (countryAt(point[0], point[1]) === "BG") {
      current.push(point);
      continue;
    }
    if (current.length > 0) {
      segments.push(current);
      current = [];
    }
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

/**
 * Notices on the route, in driving order. A notice with a stretch counts when the
 * route follows it, and is placed where the driver meets it; one without a
 * stretch counts within 300 m of its point.
 */
export function hazardsAlongRoute(
  hazards: RoadHazard[],
  line: Line,
  countryAt: (lng: number, lat: number) => string | null = countryCodeAtPoint
): RoadHazard[] {
  if (hazards.length === 0) return [];
  const road = bulgarianSegments(line, countryAt).flatMap((segment) => walk(segment));
  if (road.length === 0) return [];
  const nearest = nearestIn(road);
  const found: Array<{ at: number; hazard: RoadHazard }> = [];
  for (const { line: stretch, ...hazard } of hazards) {
    if (!stretch || stretch.length < 2) {
      const at = nearest([hazard.lng, hazard.lat], HAZARD_BUFFER_KM);
      if (at !== null) found.push({ at, hazard });
      continue;
    }
    const points = walk(stretch);
    const shared = points.flatMap((point) => nearest(point, SAME_ROAD_KM) ?? []);
    const needed = Math.min(SHARED_KM / STEP_KM, points.length / 2);
    if (shared.length < needed) continue;
    const first = shared.reduce((a, b) => Math.min(a, b));
    const last = shared.reduce((a, b) => Math.max(a, b));
    if (hazard.to_sofia !== undefined) {
      const towards = drivesToSofia(road, first, last);
      if (towards !== null && towards !== hazard.to_sofia) continue;
    }
    const [lng, lat] = road[first]!;
    found.push({ at: first, hazard: { ...hazard, lng, lat } });
  }
  return found.sort((a, b) => a.at - b.at).map((item) => item.hazard);
}

/** Null when the piece is too short to tell. */
function drivesToSofia(road: Line, first: number, last: number): boolean | null {
  const toSofia = (i: number) => {
    const [lng, lat] = road[Math.min(road.length - 1, Math.max(0, i))]!;
    return haversineKm({ lng, lat }, SOFIA);
  };
  const gained = toSofia(first - 50) - toSofia(last + 50);
  return Math.abs(gained) < 0.3 ? null : gained > 0;
}

/** The line as points at most 20 m apart. */
function walk(line: Line): Line {
  if (line.length === 0) return [];
  const points: Line = [line[0]!];
  for (let i = 1; i < line.length; i += 1) {
    const [a, b] = [line[i - 1]!, line[i]!];
    const km = haversineKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
    const steps = Math.max(1, Math.ceil(km / STEP_KM));
    for (let step = 1; step <= steps; step += 1) {
      const share = step / steps;
      points.push([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share]);
    }
  }
  return points;
}

/** Index of the closest road point within a distance (at most 300 m), by a grid of cells. */
function nearestIn(road: Line) {
  const LNG = 0.004;
  const LAT = 0.003;
  const cells = new Map<string, number[]>();
  road.forEach(([lng, lat], i) => {
    const key = `${Math.floor(lng / LNG)}|${Math.floor(lat / LAT)}`;
    const cell = cells.get(key);
    if (cell) cell.push(i);
    else cells.set(key, [i]);
  });
  return ([lng, lat]: [number, number], withinKm: number): number | null => {
    const cx = Math.floor(lng / LNG);
    const cy = Math.floor(lat / LAT);
    let best: number | null = null;
    let bestKm = withinKm;
    for (let x = cx - 1; x <= cx + 1; x += 1) {
      for (let y = cy - 1; y <= cy + 1; y += 1) {
        for (const i of cells.get(`${x}|${y}`) ?? []) {
          const km = haversineKm({ lng, lat }, { lng: road[i]![0], lat: road[i]![1] });
          if (km <= bestKm && (best === null || km < bestKm)) {
            best = i;
            bestKm = km;
          }
        }
      }
    }
    return best;
  };
}

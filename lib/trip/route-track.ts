import { haversineKm } from "@/lib/geo/haversine";
import type { GeoPoint } from "@/types/route.types";

/**
 * A planned line prepared for many position lookups during a trip: the
 * kilometre at every vertex is computed once, and each lookup checks every
 * segment (no skipped vertices, so a curve is never cut by a straight chord).
 * `scale` turns line kilometres into the router's road kilometres.
 */
export interface RouteTrack {
  coords: ReadonlyArray<readonly [number, number]>;
  /** Line kilometres from the start at each vertex. */
  cumKm: Float64Array;
  lineKm: number;
  roadKm: number;
  scale: number;
}

export interface TrackFix {
  /** Segment from vertex `index` to `index + 1`. */
  index: number;
  /** Share of that segment, 0 to 1. */
  t: number;
  /** Road kilometres from the start. */
  alongKm: number;
  /** Distance from the line. */
  distanceKm: number;
  point: GeoPoint;
}

export interface TrackPoint extends GeoPoint {
  index: number;
  /** Travel direction in degrees from north, clockwise. */
  bearing: number;
}

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG = 111.32;
/** Segments looked at around the previous fix before the whole line. */
const WINDOW_BACK = 300;
const WINDOW_AHEAD = 3000;
/** A local match closer than this is trusted without a full scan. */
const LOCAL_TRUST_KM = 0.25;
/** Two stretches this close in distance count as a tie; the one nearer the hint wins. */
const TIE_KM = 0.01;

export function buildRouteTrack(
  coords: ReadonlyArray<readonly [number, number]>,
  roadKm?: number
): RouteTrack {
  const cumKm = new Float64Array(Math.max(1, coords.length));
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1]!;
    const b = coords[i]!;
    cumKm[i] =
      cumKm[i - 1]! +
      haversineKm({ lng: a[0], lat: a[1] }, { lng: b[0], lat: b[1] });
  }
  const lineKm = coords.length > 1 ? cumKm[coords.length - 1]! : 0;
  const road = roadKm != null && roadKm > 0 ? roadKm : lineKm;
  return {
    coords,
    cumKm,
    lineKm,
    roadKm: road,
    scale: lineKm > 0 ? road / lineKm : 1,
  };
}

const cache = new WeakMap<object, Map<number, RouteTrack>>();

/** The same track for the same coordinates array, built once. */
export function routeTrack(
  coords: ReadonlyArray<readonly [number, number]>,
  roadKm?: number
): RouteTrack {
  const key = roadKm ?? -1;
  let byKm = cache.get(coords);
  if (!byKm) {
    byKm = new Map();
    cache.set(coords, byKm);
  }
  let track = byKm.get(key);
  if (!track) {
    track = buildRouteTrack(coords, roadKm);
    byKm.set(key, track);
  }
  return track;
}

interface Best {
  index: number;
  t: number;
  d2: number;
}

function scan(
  track: RouteTrack,
  point: GeoPoint,
  from: number,
  to: number,
  hint: number | null = null
): Best {
  const kx = Math.cos((point.lat * Math.PI) / 180) * KM_PER_DEG_LNG;
  const ky = KM_PER_DEG_LAT;
  const coords = track.coords;
  let best: Best = { index: from, t: 0, d2: Infinity };
  for (let i = from; i < to; i++) {
    const a = coords[i]!;
    const b = coords[i + 1]!;
    const ax = (a[0] - point.lng) * kx;
    const ay = (a[1] - point.lat) * ky;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * ky;
    const len2 = dx * dx + dy * dy;
    let t = len2 === 0 ? 0 : -(ax * dx + ay * dy) / len2;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
    const px = ax + dx * t;
    const py = ay + dy * t;
    const d2 = px * px + py * py;
    if (d2 < best.d2) {
      // A stretch that is only as close as the best one so far but further
      // from the hint (the other carriageway, the road back) does not win.
      if (
        hint != null &&
        best.d2 !== Infinity &&
        Math.sqrt(best.d2) - Math.sqrt(d2) <= TIE_KM &&
        Math.abs(i - hint) > Math.abs(best.index - hint)
      ) {
        continue;
      }
      best = { index: i, t, d2 };
    } else if (
      hint != null &&
      Math.sqrt(d2) - Math.sqrt(best.d2) <= TIE_KM &&
      Math.abs(i - hint) < Math.abs(best.index - hint)
    ) {
      best = { index: i, t, d2 };
    }
  }
  return best;
}

function fixFrom(track: RouteTrack, best: Best, point: GeoPoint): TrackFix {
  const a = track.coords[best.index]!;
  const b = track.coords[Math.min(best.index + 1, track.coords.length - 1)]!;
  const on = {
    lng: a[0] + (b[0] - a[0]) * best.t,
    lat: a[1] + (b[1] - a[1]) * best.t,
  };
  const segKm = track.cumKm[best.index + 1]! - track.cumKm[best.index]!;
  const lineAlong = track.cumKm[best.index]! + segKm * best.t;
  return {
    index: best.index,
    t: best.t,
    alongKm: Math.min(track.roadKm, lineAlong * track.scale),
    distanceKm: haversineKm(on, point),
    point: on,
  };
}

/**
 * The closest place on the line. With `hint` (the segment of the previous
 * fix) the nearby stretch is tried first, so a road that passes the same spot
 * twice keeps the driver on the stretch they are actually on.
 */
export function locateOnTrack(
  track: RouteTrack,
  point: GeoPoint,
  hint?: number | null
): TrackFix {
  const n = track.coords.length;
  if (n === 0) {
    return { index: 0, t: 0, alongKm: 0, distanceKm: Infinity, point };
  }
  if (n === 1) {
    const only = { lng: track.coords[0]![0], lat: track.coords[0]![1] };
    return {
      index: 0,
      t: 0,
      alongKm: 0,
      distanceKm: haversineKm(only, point),
      point: only,
    };
  }
  const last = n - 1;
  if (hint != null && hint >= 0 && hint < last) {
    const local = scan(
      track,
      point,
      Math.max(0, hint - WINDOW_BACK),
      Math.min(last, hint + WINDOW_AHEAD),
      hint
    );
    const localFix = fixFrom(track, local, point);
    if (localFix.distanceKm <= LOCAL_TRUST_KM) return localFix;
    const full = fixFrom(track, scan(track, point, 0, last, hint), point);
    // Prefer the stretch the driver was on unless another is clearly closer.
    return full.distanceKm < localFix.distanceKm - 0.05 ? full : localFix;
  }
  return fixFrom(track, scan(track, point, 0, last), point);
}

function bearingDeg(a: readonly [number, number], b: readonly [number, number]) {
  const toRad = Math.PI / 180;
  const lat1 = a[1] * toRad;
  const lat2 = b[1] * toRad;
  const dLng = (b[0] - a[0]) * toRad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/** The vertex index at or before a road kilometre. */
export function indexAtKm(track: RouteTrack, alongKm: number): number {
  const n = track.coords.length;
  if (n < 2) return 0;
  const target = Math.max(0, alongKm / track.scale);
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (track.cumKm[mid]! <= target) lo = mid;
    else hi = mid - 1;
  }
  return Math.min(lo, n - 2);
}

/** The point and travel direction at a road kilometre (clamped to the line). */
export function pointOnTrack(track: RouteTrack, alongKm: number): TrackPoint {
  const n = track.coords.length;
  if (n === 0) return { lng: 0, lat: 0, index: 0, bearing: 0 };
  if (n === 1) {
    return { lng: track.coords[0]![0], lat: track.coords[0]![1], index: 0, bearing: 0 };
  }
  const i = indexAtKm(track, alongKm);
  const a = track.coords[i]!;
  const b = track.coords[i + 1]!;
  const segKm = track.cumKm[i + 1]! - track.cumKm[i]!;
  const lineKm = Math.min(track.lineKm, Math.max(0, alongKm / track.scale));
  const t = segKm > 0 ? Math.min(1, Math.max(0, (lineKm - track.cumKm[i]!) / segKm)) : 0;
  return {
    lng: a[0] + (b[0] - a[0]) * t,
    lat: a[1] + (b[1] - a[1]) * t,
    index: i,
    bearing: bearingDeg(a, b),
  };
}

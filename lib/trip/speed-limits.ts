import { encodePolyline } from "@/lib/geo/encode-polyline";
import { indexAtKm, type RouteTrack } from "@/lib/trip/route-track";

/**
 * The posted limit on a stretch, in kilometres from the start of the line that
 * was asked for. `limit` 0 means none (a German motorway). Stretches whose
 * limit the map does not know are left out: nothing is guessed.
 */
export interface LimitRange {
  from_km: number;
  to_km: number;
  limit: number;
}

/** The road is asked for in pieces of this length, as the driver gets there. */
export const LIMIT_CHUNK_KM = 20;
/** The next piece is fetched this long before the current one ends. */
const PRELOAD_KM = 6;
export const MAX_LIMIT_POINTS = 1_500;
const SEND_POINTS = 1_000;

/** The pieces to have at hand for this position. */
export function chunksFor(alongKm: number, roadKm: number): number[] {
  const last = Math.max(0, Math.ceil(roadKm / LIMIT_CHUNK_KM) - 1);
  const current = Math.min(last, Math.max(0, Math.floor(alongKm / LIMIT_CHUNK_KM)));
  const near = (current + 1) * LIMIT_CHUNK_KM - alongKm <= PRELOAD_KM;
  return near && current < last ? [current, current + 1] : [current];
}

/** The line of one piece, encoded, and the road kilometre it begins at. */
export function chunkLine(
  track: RouteTrack,
  chunk: number
): { line: string; startKm: number; km: number } | null {
  if (track.coords.length < 2) return null;
  const from = indexAtKm(track, chunk * LIMIT_CHUNK_KM);
  const to = Math.min(
    track.coords.length - 1,
    indexAtKm(track, Math.min(track.roadKm, (chunk + 1) * LIMIT_CHUNK_KM)) + 1
  );
  const all = track.coords.slice(from, to + 1);
  if (all.length < 2) return null;
  // A very detailed line is thinned: the server finds the road all the same.
  const every = Math.ceil(all.length / SEND_POINTS);
  const points = all.filter((_, i) => i % every === 0 || i === all.length - 1);
  return {
    line: encodePolyline(points),
    startKm: track.cumKm[from]! * track.scale,
    km: (track.cumKm[to]! - track.cumKm[from]!) * track.scale,
  };
}

/** The limit at a kilometre; null when it is not known there. */
export function limitAt(ranges: readonly LimitRange[], km: number): number | null {
  return ranges.find((range) => km >= range.from_km && km < range.to_km)?.limit ?? null;
}

/** Devices and signs both round; a few km/h over is not "too fast" yet. */
export const OVER_BY_KMH = 4;

export function isOverLimit(speedKmh: number | null, limit: number | null): boolean {
  return speedKmh != null && limit != null && limit > 0 && speedKmh >= limit + OVER_BY_KMH;
}

/**
 * The sign to show. A car's 90 or 130 does not hold for a lorry, whose own
 * lower limits the map does not know, so it sees only 80 and less.
 */
export function shownLimit(limit: number | null, truck: boolean): number | null {
  if (limit == null || limit <= 0) return null;
  return truck && limit > 80 ? null : limit;
}

export interface SpeedFix {
  lng: number;
  lat: number;
  at?: number;
  accuracy?: number;
  speed?: number | null;
}

/** Below walking pace the device's number is noise. */
const STANDING_MPS = 0.9;
/** An older position says nothing about the speed now. */
export const SPEED_STALE_MS = 6_000;

/**
 * Speed in km/h from the device, or from the last two positions when it gives
 * none (some report null or -1). Null when it cannot be told.
 */
export function speedKmh(
  fix: SpeedFix | null,
  previous: SpeedFix | null,
  distanceKm: (a: SpeedFix, b: SpeedFix) => number
): number | null {
  if (!fix) return null;
  let mps: number | null =
    fix.speed != null && Number.isFinite(fix.speed) && fix.speed >= 0 ? fix.speed : null;
  if (mps == null && previous?.at != null && fix.at != null) {
    const seconds = (fix.at - previous.at) / 1000;
    const noisy = Math.max(fix.accuracy ?? 0, previous.accuracy ?? 0) > 30;
    if (seconds >= 0.8 && seconds <= 10 && !noisy) {
      mps = (distanceKm(previous, fix) * 1000) / seconds;
      if (mps > 70) mps = null;
    }
  }
  if (mps == null) return null;
  return mps < STANDING_MPS ? 0 : Math.round(mps * 3.6);
}

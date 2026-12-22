import { haversineKm } from "@/lib/geo/haversine";
import {
  locateOnTrack,
  pointOnTrack,
  type RouteTrack,
} from "@/lib/trip/route-track";

/** One position from the device. */
export interface MotionFix {
  lng: number;
  lat: number;
  atMs: number;
  accuracyM?: number | null;
  /** Metres per second, when the device reports it. */
  speedMps?: number | null;
  /** Degrees from north, when the device reports it. */
  headingDeg?: number | null;
}

export interface MotionFrame {
  lng: number;
  lat: number;
  /** Travel direction, degrees from north; null while standing still and unknown. */
  bearing: number | null;
  /** True while the marker rides the planned line. */
  onRoute: boolean;
}

/** How quickly the shown position catches up with the estimate (seconds). */
const CATCH_UP_S = 0.45;
/** How long the position is carried forward without a new fix. */
const MAX_PREDICT_MS = 30_000;
/** Off the line the guess is rougher, so it is carried for less time. */
const MAX_FREE_PREDICT_MS = 8_000;
/** Slower than this counts as standing still (GPS drifts when parked). */
const STILL_MPS = 0.8;
const MAX_MPS = 70;
/** Further than this from the shown point and it jumps instead of gliding. */
const JUMP_KM = 2;
/** A small step back is ignored so the marker never wobbles backwards. */
const HOLD_BACK_KM = 0.08;

const toRad = Math.PI / 180;

function snapLimitKm(accuracyM: number | null | undefined): number {
  const accuracy = accuracyM != null && Number.isFinite(accuracyM) ? accuracyM : 30;
  return Math.min(90, Math.max(35, accuracy * 1.2)) / 1000;
}

function moveKm(
  lng: number,
  lat: number,
  bearing: number,
  km: number
): { lng: number; lat: number } {
  const dLat = (km * Math.cos(bearing * toRad)) / 110.574;
  const dLng =
    (km * Math.sin(bearing * toRad)) /
    (111.32 * Math.max(0.01, Math.cos(lat * toRad)));
  return { lng: lng + dLng, lat: lat + dLat };
}

function bearingBetween(
  a: { lng: number; lat: number },
  b: { lng: number; lat: number }
): number {
  const lat1 = a.lat * toRad;
  const lat2 = b.lat * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) / toRad) + 360) % 360;
}

/**
 * Turns sparse, jumpy GPS fixes into a position that moves every frame.
 * On the planned line it carries the driver forward along the road at the
 * last speed (also through a short loss of signal) and glides to each new fix
 * instead of jumping; off the line it does the same in a straight line along
 * the reported heading. Pure: the caller supplies the clock.
 */
export class SmoothMotion {
  private track: RouteTrack | null;
  private fix: MotionFix | null = null;
  private fixAlongKm = 0;
  private fixIndex: number | null = null;
  private fixOnRoute = false;
  private speedMps = 0;
  private heading: number | null = null;
  private shownAlongKm: number | null = null;
  private shown: { lng: number; lat: number } | null = null;
  /** What the shown point was off the line when it snapped on; fades away. */
  private offset = { lng: 0, lat: 0 };
  private lastFrameMs: number | null = null;

  constructor(track: RouteTrack | null) {
    this.track = track;
  }

  /** A new planned line (after a reroute): the marker glides onto it. */
  setTrack(track: RouteTrack | null): void {
    if (track === this.track) return;
    this.track = track;
    this.fixIndex = null;
    // Treat the old line as left, so the marker glides onto the new one.
    this.fixOnRoute = false;
    if (this.fix) this.push(this.fix, true);
  }

  push(fix: MotionFix, replay = false): void {
    const previous = replay ? null : this.fix;
    let onRoute = false;
    let alongKm = 0;
    if (this.track && this.track.coords.length >= 2) {
      const located = locateOnTrack(this.track, fix, this.fixIndex);
      onRoute = located.distanceKm <= snapLimitKm(fix.accuracyM);
      alongKm = located.alongKm;
      this.fixIndex = located.index;
    }

    let speed: number | null =
      fix.speedMps != null && Number.isFinite(fix.speedMps) && fix.speedMps >= 0
        ? fix.speedMps
        : null;
    if (speed == null && previous) {
      const dt = (fix.atMs - previous.atMs) / 1000;
      if (dt >= 0.5) {
        const km =
          onRoute && this.fixOnRoute
            ? Math.max(0, alongKm - this.fixAlongKm)
            : haversineKm(previous, fix);
        speed = (km * 1000) / dt;
      }
    }
    if (speed != null) {
      speed = Math.min(MAX_MPS, speed);
      this.speedMps = previous ? this.speedMps * 0.35 + speed * 0.65 : speed;
    }
    if (this.speedMps < STILL_MPS) this.speedMps = 0;

    if (fix.headingDeg != null && Number.isFinite(fix.headingDeg) && this.speedMps > 0) {
      this.heading = fix.headingDeg;
    } else if (previous && haversineKm(previous, fix) > 0.01) {
      this.heading = bearingBetween(previous, fix);
    }

    // Leaving the line or coming back: keep the shown point where it is.
    if (onRoute && !this.fixOnRoute && this.shown && this.track) {
      const here = locateOnTrack(this.track, this.shown, this.fixIndex);
      this.shownAlongKm = here.alongKm;
      this.offset = {
        lng: this.shown.lng - here.point.lng,
        lat: this.shown.lat - here.point.lat,
      };
    }

    this.fix = fix;
    this.fixAlongKm = alongKm;
    this.fixOnRoute = onRoute;
  }

  /** The smoothed speed in metres per second; 0 while standing still. */
  get speed(): number {
    return this.speedMps;
  }

  /** Where to draw the driver at `nowMs`; null before the first fix. */
  frame(nowMs: number): MotionFrame | null {
    const fix = this.fix;
    if (!fix) return null;
    const dtS =
      this.lastFrameMs == null
        ? 1
        : Math.min(0.25, Math.max(0, (nowMs - this.lastFrameMs) / 1000));
    this.lastFrameMs = nowMs;
    const blend = 1 - Math.exp(-dtS / CATCH_UP_S);
    const elapsedMs = Math.max(0, nowMs - fix.atMs);

    if (this.fixOnRoute && this.track) {
      const predicted = Math.min(
        this.track.roadKm,
        this.fixAlongKm +
          (this.speedMps * Math.min(elapsedMs, MAX_PREDICT_MS)) / 1_000_000
      );
      if (
        this.shownAlongKm == null ||
        Math.abs(predicted - this.shownAlongKm) > JUMP_KM
      ) {
        this.shownAlongKm = predicted;
        this.offset = { lng: 0, lat: 0 };
      } else if (
        predicted >= this.shownAlongKm ||
        this.shownAlongKm - predicted > HOLD_BACK_KM
      ) {
        this.shownAlongKm += (predicted - this.shownAlongKm) * blend;
      }
      const onLine = pointOnTrack(this.track, this.shownAlongKm);
      this.offset = {
        lng: this.offset.lng * (1 - blend),
        lat: this.offset.lat * (1 - blend),
      };
      this.shown = {
        lng: onLine.lng + this.offset.lng,
        lat: onLine.lat + this.offset.lat,
      };
      return {
        ...this.shown,
        bearing: onLine.bearing,
        onRoute: true,
      };
    }

    const target =
      this.speedMps > 0 && this.heading != null
        ? moveKm(
            fix.lng,
            fix.lat,
            this.heading,
            (this.speedMps * Math.min(elapsedMs, MAX_FREE_PREDICT_MS)) / 1_000_000
          )
        : { lng: fix.lng, lat: fix.lat };
    if (!this.shown || haversineKm(this.shown, target) > JUMP_KM) {
      this.shown = target;
    } else {
      this.shown = {
        lng: this.shown.lng + (target.lng - this.shown.lng) * blend,
        lat: this.shown.lat + (target.lat - this.shown.lat) * blend,
      };
    }
    this.shownAlongKm = null;
    return { ...this.shown, bearing: this.heading, onRoute: false };
  }
}

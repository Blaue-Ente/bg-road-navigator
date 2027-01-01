import { haversineKm } from "@/lib/geo/haversine";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { etaAtKm } from "@/lib/trip/pace";

/** A pause this long counts as a rest; a lorry's break has to last longer. */
export const REST_PAUSE_MIN = 15;
export const TRUCK_REST_PAUSE_MIN = 45;
/** And this long as the night's sleep (for a lorry: the shortest daily rest). */
export const NIGHT_PAUSE_MIN = 6 * 60;
export const TRUCK_NIGHT_PAUSE_MIN = 9 * 60;

/** The driver stands for a while: nothing is followed or said until they go on. */
export interface TripPause {
  sinceMs: number;
  /** Kilometre of the road; null when the position was not known. */
  km: number | null;
  /** The road that kilometre belongs to. */
  road: string;
}

/** Tells roads apart whose kilometres count from different points. */
export const roadOf = (plan: TripPlannerResult) =>
  `${plan.generated_at}|${plan.route.reroute_count ?? 0}`;

export function parsePause(value: unknown): TripPause | null {
  const row = value as Partial<TripPause> | null | undefined;
  if (!row || typeof row.sinceMs !== "number" || typeof row.road !== "string") return null;
  return { sinceMs: row.sinceMs, road: row.road, km: typeof row.km === "number" ? row.km : null };
}

/**
 * The plan after a pause: one long enough to rest starts the driving time
 * anew. The same object when it was short or its place is not known.
 */
export function planAfterPause(
  plan: TripPlannerResult,
  pause: TripPause,
  nowMs: number
): TripPlannerResult {
  const min = Math.round((nowMs - pause.sinceMs) / 60_000);
  const enough = plan.truck ? TRUCK_REST_PAUSE_MIN : REST_PAUSE_MIN;
  if (pause.km == null || pause.road !== roadOf(plan) || min < enough) return plan;
  const last = { id: `pause-${pause.sinceMs}`, km: pause.km, min };
  const known = plan.route.pauses ?? [];
  return { ...plan, route: { ...plan.route, pauses: [...known, last] } };
}

export interface BreakPoint {
  id: string;
  km: number;
}

/** The last rest (or night) up to a kilometre: a stop of the plan or a pause. */
export function lastBreak(
  plan: TripPlannerResult,
  stop: PlanStop | null,
  alongKm: number,
  kind: "rest" | "night"
): BreakPoint | null {
  const least =
    kind === "night" ? (plan.truck ? TRUCK_NIGHT_PAUSE_MIN : NIGHT_PAUSE_MIN) : 0;
  let best: BreakPoint | null = stop ? { id: stop.id, km: stop.distance_from_start_km } : null;
  for (const pause of plan.route.pauses ?? []) {
    // The first position after it may lie a little behind the last one before.
    if (pause.min < least || pause.km > alongKm + 0.3) continue;
    if (!best || pause.km >= best.km) best = { id: pause.id, km: Math.min(pause.km, alongKm) };
  }
  return best;
}

/**
 * When a trip that runs to plan would have had to start to be where this one
 * is now. Notices are timed from it, so pauses, queues and new roads move them.
 */
export function startForSchedule(
  plan: TripPlannerResult,
  alongKm: number,
  nowMs: number
): Date | null {
  const added = new Set((plan.route.added_stops ?? []).map((row) => row.id));
  const next = plan.stops
    .filter((stop) => !stop.optional && !stop.kinds.includes("sight") && !added.has(stop.id))
    .filter((stop) => stop.distance_from_start_km > alongKm + 0.4)
    .sort((a, b) => a.distance_from_start_km - b.distance_from_start_km)[0];
  const planned = Date.parse(next?.eta ?? plan.route.arrive_at ?? "");
  const real = etaAtKm(
    plan,
    alongKm,
    next?.distance_from_start_km ?? Math.max(1, plan.route.distance_km),
    nowMs
  );
  const start = Date.parse(plan.depart_at) + real - planned;
  return Number.isFinite(start) ? new Date(start) : null;
}

/** Faster than anybody walks or runs: the car is on its way again. */
const DRIVING_MPS = 7;
/** Positions are compared over at least this long, so GPS noise is no speed. */
const WINDOW_MS = 15_000;
const WINDOWS = 2;

/** Notices that a driver who forgot to tap "go on" is driving again. */
export class PauseWatch {
  private from: { lng: number; lat: number; atMs: number; accuracyM: number } | null = null;
  private fast = 0;

  observe(fix: { lng: number; lat: number; atMs: number; accuracyM: number }): boolean {
    if (fix.accuracyM > 500) return false;
    const from = this.from;
    if (!from) {
      this.from = fix;
      return false;
    }
    const ms = fix.atMs - from.atMs;
    if (ms < WINDOW_MS) return false;
    const metres = haversineKm(from, fix) * 1000 - from.accuracyM - fix.accuracyM;
    this.from = fix;
    // A long hole says nothing about the speed now.
    this.fast = ms <= WINDOW_MS * 8 && metres / (ms / 1000) >= DRIVING_MPS ? this.fast + 1 : 0;
    return this.fast >= WINDOWS;
  }
}

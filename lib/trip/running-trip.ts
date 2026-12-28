import { deletePlan, getPlan, putPlan, type OfflinePlanRecord } from "@/lib/offline/db";
import { planForOffline } from "@/lib/offline/pack-plan";
import type { TripPlannerResult } from "@/lib/planner/types";
import type { PlanningVia } from "@/lib/stores/route.store";

/**
 * The trip under way, kept on the device, so a page that was closed, reloaded
 * or left with "back" can go on with it.
 */

export const RUNNING_KEY = "bg-road-trip-running";
const PLAN_ID = "running";
/** Later than this the trip is over, whatever was pressed. */
export const RESUME_MAX_MS = 12 * 3_600_000;

export interface RunningTrip {
  startedAtMs: number;
  seenMs: number;
  to: string;
}

/** The marker as stored, when it is one and not too old. */
export function parseRunning(raw: string | null, nowMs: number): RunningTrip | null {
  if (!raw) return null;
  try {
    const row = JSON.parse(raw) as Partial<RunningTrip> | null;
    if (!row || typeof row.startedAtMs !== "number" || typeof row.seenMs !== "number") return null;
    if (typeof row.to !== "string" || nowMs - row.seenMs > RESUME_MAX_MS) return null;
    return { startedAtMs: row.startedAtMs, seenMs: row.seenMs, to: row.to };
  } catch {
    return null;
  }
}

export function readRunning(nowMs: number): RunningTrip | null {
  try {
    return parseRunning(localStorage.getItem(RUNNING_KEY), nowMs);
  } catch {
    return null;
  }
}

export function markRunning(trip: RunningTrip): void {
  try {
    localStorage.setItem(RUNNING_KEY, JSON.stringify(trip));
  } catch {
    // Without storage there is nothing to come back to.
  }
}

/** Without what providers do not let us keep; everything else as it was. */
export const keepRunningPlan = (plan: TripPlannerResult, via: PlanningVia[]) =>
  putPlan(PLAN_ID, { plan: { ...planForOffline(plan), offline: plan.offline }, via });

export const runningPlan = (): Promise<OfflinePlanRecord | undefined> => getPlan(PLAN_ID);

export async function forgetRunning(): Promise<void> {
  try {
    localStorage.removeItem(RUNNING_KEY);
  } catch {
    // Nothing was kept then.
  }
  await deletePlan(PLAN_ID).catch(() => undefined);
}

/** Tells one road from another: a new plan, a new road, or other stops. */
export const roadKeyOf = (plan: TripPlannerResult) =>
  `${plan.generated_at}|${plan.route.reroute_count ?? 0}|${plan.stops.length}`;

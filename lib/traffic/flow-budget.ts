import { eq, sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { osmQueryCache } from "@/lib/db/schema";

/**
 * Counts the traffic-flow tiles all servers fetched from TomTom today (UTC).
 * Each server keeps its own uncounted calls and adds them to one Neon row
 * (`osm_query_cache`, key `tomtom-flow-count:<day>`, no new SQL) every 25
 * calls or 30 seconds, reading the total back. A cold server reads the total
 * at most once a minute. Without a database the count is this server's only.
 */

const FLUSH_EVERY = 25;
const FLUSH_MS = 30_000;
const REFRESH_MS = 60_000;

interface State {
  day: string;
  known: number;
  pending: number;
  lastSync: number;
  syncing: Promise<void> | null;
}

const state: State = { day: "", known: 0, pending: 0, lastSync: 0, syncing: null };

export function utcDay(nowMs: number): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function roll(nowMs: number) {
  const day = utcDay(nowMs);
  if (state.day !== day) {
    state.day = day;
    state.known = 0;
    state.pending = 0;
    state.lastSync = 0;
  }
}

function rowKey(day: string) {
  return `tomtom-flow-count:${day}`;
}

function countOf(payload: unknown): number {
  const n = Number((payload as { count?: unknown } | null)?.count);
  return Number.isFinite(n) ? n : 0;
}

async function sync(nowMs: number): Promise<void> {
  const day = state.day;
  const delta = state.pending;
  state.lastSync = nowMs;
  if (!isDatabaseConfigured()) {
    state.known += delta;
    state.pending -= delta;
    return;
  }
  try {
    const db = getDb();
    if (delta > 0) {
      const rows = await db
        .insert(osmQueryCache)
        .values({
          cacheKey: rowKey(day),
          kind: "counter",
          payload: { count: delta },
          fetchedAt: new Date(nowMs),
          expiresAt: new Date(nowMs + 2 * 86_400_000),
        })
        .onConflictDoUpdate({
          target: osmQueryCache.cacheKey,
          set: {
            payload: sql`jsonb_build_object('count', coalesce((${osmQueryCache.payload}->>'count')::int, 0) + ${delta})`,
            fetchedAt: new Date(nowMs),
          },
        })
        .returning({ payload: osmQueryCache.payload });
      if (state.day === day) {
        state.pending -= delta;
        state.known = countOf(rows[0]?.payload);
      }
    } else {
      const rows = await db
        .select({ payload: osmQueryCache.payload })
        .from(osmQueryCache)
        .where(eq(osmQueryCache.cacheKey, rowKey(day)))
        .limit(1);
      if (state.day === day) state.known = Math.max(state.known, countOf(rows[0]?.payload));
    }
  } catch {
    // Database down or not migrated: keep counting on this server.
    if (state.day === day) {
      state.known += delta;
      state.pending -= delta;
    }
  }
}

function startSync(nowMs: number): Promise<void> {
  if (!state.syncing) {
    state.syncing = sync(nowMs).finally(() => {
      state.syncing = null;
    });
  }
  return state.syncing;
}

/** Calls counted so far today, as far as this server knows. */
export function flowCallsToday(nowMs = Date.now()): number {
  roll(nowMs);
  return state.known + state.pending;
}

/** Reads the shared total when this server's view is over a minute old. */
export async function refreshFlowBudget(nowMs = Date.now()): Promise<void> {
  roll(nowMs);
  if (nowMs - state.lastSync >= REFRESH_MS) await startSync(nowMs);
}

/** True while today's calls stay under the limit. */
export function flowBudgetAllows(limit: number, nowMs = Date.now()): boolean {
  return flowCallsToday(nowMs) < limit;
}

/** Counts one call to TomTom; adds the batch to the shared row now and then. */
export function noteFlowCall(nowMs = Date.now()): Promise<void> | null {
  roll(nowMs);
  state.pending += 1;
  if (state.pending >= FLUSH_EVERY || nowMs - state.lastSync >= FLUSH_MS) {
    return startSync(nowMs);
  }
  return null;
}

export function resetFlowBudgetForTests() {
  state.day = "";
  state.known = 0;
  state.pending = 0;
  state.lastSync = 0;
  state.syncing = null;
}

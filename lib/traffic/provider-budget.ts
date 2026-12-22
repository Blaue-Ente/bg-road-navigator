import { like, sql } from "drizzle-orm";
import { getDb, isDatabaseConfigured } from "@/lib/db";
import { osmQueryCache } from "@/lib/db/schema";

/**
 * Counts the calls all servers make to the traffic providers, one Neon row per
 * product and UTC day (`osm_query_cache`, key `tomtom-flow-count:2026-12-22`,
 * no new SQL), and keeps TomTom inside its free allowance, which is monthly
 * (docs.tomtom.com/pricing, read 2026-12-22). Only numbers are stored. Without
 * a database the count is this server's only.
 *
 * A month's calls are let out day by day: what was not used carries over, and
 * at most two days are used ahead, so one busy day cannot empty the month.
 */
export type BudgetProduct = "flow" | "incidents" | "search" | "here";

interface ProductRule {
  prefix: string;
  /** Calls a month; null counts without ever stopping. */
  monthly: number | null;
  env?: string;
  /** Uncounted calls a server may hold back before writing them down. */
  flushEvery: number;
}

/** 90% of TomTom's free monthly calls: its own count may differ a little. */
const RULES: Record<BudgetProduct, ProductRule> = {
  flow: { prefix: "tomtom-flow-count:", monthly: 180_000, env: "TOMTOM_FLOW_MONTHLY_LIMIT", flushEvery: 25 },
  incidents: { prefix: "tomtom-incidents-count:", monthly: 2_250, env: "TOMTOM_INCIDENTS_MONTHLY_LIMIT", flushEvery: 1 },
  search: { prefix: "tomtom-search-count:", monthly: 2_250, env: "TOMTOM_SEARCH_MONTHLY_LIMIT", flushEvery: 1 },
  // HERE is the main source of incidents: counted, so its use is known, never stopped.
  here: { prefix: "here-incidents-count:", monthly: null, flushEvery: 1 },
};

const FLUSH_MS = 30_000;
const REFRESH_MS = 60_000;
const KEEP_MS = 40 * 86_400_000;
const DAYS_AHEAD = 2;

interface State {
  month: string;
  known: number;
  pending: number;
  lastSync: number;
  pausedUntil: number;
  syncing: Promise<void> | null;
}

const fresh = (): State => ({ month: "", known: 0, pending: 0, lastSync: 0, pausedUntil: 0, syncing: null });
const states: Record<BudgetProduct, State> = {
  flow: fresh(),
  incidents: fresh(),
  search: fresh(),
  here: fresh(),
};

function roll(product: BudgetProduct, nowMs: number): State {
  const month = new Date(nowMs).toISOString().slice(0, 7);
  const state = states[product];
  if (state.month !== month) {
    // A sync still running belongs to the old state object and cannot touch the new one.
    states[product] = { ...fresh(), month, pausedUntil: state.pausedUntil };
  }
  return states[product];
}

export function monthlyLimit(
  product: BudgetProduct,
  env: Record<string, string | undefined> = process.env
): number | null {
  const rule = RULES[product];
  const raw = rule.env ? Number(env[rule.env]) : NaN;
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : rule.monthly;
}

/** Calls let out from the first of the month up to and including this day. */
export function releasedSoFar(limit: number, nowMs: number): number {
  const now = new Date(nowMs);
  const days = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0)).getUTCDate();
  return Math.floor(limit * Math.min(1, (now.getUTCDate() + DAYS_AHEAD) / days));
}

const countSql = sql`(${osmQueryCache.payload}->>'count')::int`;

async function sync(product: BudgetProduct, state: State, nowMs: number): Promise<void> {
  const delta = state.pending;
  state.lastSync = nowMs;
  const { prefix } = RULES[product];
  let written = false;
  if (isDatabaseConfigured()) {
    try {
      const db = getDb();
      if (delta > 0) {
        const expiresAt = new Date(nowMs + KEEP_MS);
        await db
          .insert(osmQueryCache)
          .values({
            cacheKey: prefix + new Date(nowMs).toISOString().slice(0, 10),
            kind: "counter",
            payload: { count: delta },
            fetchedAt: new Date(nowMs),
            expiresAt,
          })
          .onConflictDoUpdate({
            target: osmQueryCache.cacheKey,
            set: {
              payload: sql`jsonb_build_object('count', coalesce(${countSql}, 0) + ${delta})`,
              fetchedAt: new Date(nowMs),
              expiresAt,
            },
          });
        written = true;
        state.pending -= delta;
        state.known += delta;
      }
      const rows = await db
        .select({ total: sql<number>`coalesce(sum(${countSql}), 0)::int` })
        .from(osmQueryCache)
        .where(like(osmQueryCache.cacheKey, `${prefix}${state.month}-%`));
      state.known = Math.max(state.known, Number(rows[0]?.total) || 0);
      return;
    } catch {
      // Database down or not migrated: keep counting on this server.
    }
  }
  if (!written) {
    state.known += delta;
    state.pending -= delta;
  }
}

function startSync(product: BudgetProduct, state: State, nowMs: number): Promise<void> {
  if (!state.syncing) {
    state.syncing = sync(product, state, nowMs).finally(() => {
      state.syncing = null;
    });
  }
  return state.syncing;
}

/** Calls counted so far this month, as far as this server knows. */
export function callsThisMonth(product: BudgetProduct, nowMs = Date.now()): number {
  const state = roll(product, nowMs);
  return state.known + state.pending;
}

/** Reads the shared total when this server's view is over a minute old. */
export async function refreshBudget(product: BudgetProduct, nowMs = Date.now()): Promise<void> {
  const state = roll(product, nowMs);
  if (nowMs - state.lastSync >= REFRESH_MS) await startSync(product, state, nowMs);
}

/** True while the calls stay under what the month has let out and the provider did not refuse. */
export function budgetAllows(product: BudgetProduct, nowMs = Date.now()): boolean {
  const state = roll(product, nowMs);
  if (nowMs < state.pausedUntil) return false;
  const limit = monthlyLimit(product);
  return limit === null || state.known + state.pending < releasedSoFar(limit, nowMs);
}

/** Counts one call; adds the batch to the shared row now and then. */
export function noteCall(product: BudgetProduct, nowMs = Date.now()): Promise<void> | null {
  const state = roll(product, nowMs);
  state.pending += 1;
  if (state.pending >= RULES[product].flushEvery || nowMs - state.lastSync >= FLUSH_MS) {
    return startSync(product, state, nowMs);
  }
  return null;
}

/**
 * Writes down what `noteCall` still holds back. Run it after the response: a
 * server that goes to sleep with a few uncounted calls would lose them. The
 * short wait lets one write cover all tiles of a map view.
 */
export async function settleBudget(product: BudgetProduct, waitMs = 1_500): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, waitMs));
  await states[product].syncing;
  const state = roll(product, Date.now());
  if (state.pending > 0) await startSync(product, state, Date.now());
}

/**
 * After a refusal, stop asking on this server: an hour for 403 (the allowance
 * is used up or the key is wrong), ten minutes for 429 (too fast).
 */
export function noteRefusal(product: BudgetProduct, status: number, nowMs = Date.now()): void {
  if (status !== 403 && status !== 429) return;
  roll(product, nowMs).pausedUntil = nowMs + (status === 403 ? 60 : 10) * 60_000;
}

export function resetBudgetsForTests(): void {
  for (const product of Object.keys(states) as BudgetProduct[]) states[product] = fresh();
}

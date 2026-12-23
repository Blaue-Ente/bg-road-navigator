/**
 * Nakordoni.eu Border Queue API
 * Explorer plan: 2 req/s, daily quotas — https://nakordoni.eu/en/developers
 *
 * Every live HTTP call goes through {@link nakordoniMeteredFetch}: per-instance
 * serialization, cross-instance slot reservation (Neon), in-flight dedupe,
 * 15-minute response cache, and 429 backoff.
 */

import { getDb, isDatabaseConfigured, normalizeDbError } from "@/lib/db";
import { nakordoniRate } from "@/lib/db/schema";
import { eq, sql } from "drizzle-orm";

export const NAKORDONI_DATA_ROOT = "https://nakordoni.eu";

/** ~1.6 req/s per instance — under the 2 req/s hard limit with headroom. */
export const NAKORDONI_MIN_GAP_MS = 600;
export const NAKORDONI_RESPONSE_CACHE_MS = 15 * 60 * 1000;
const MAX_429_RETRIES = 2;
/** A request that would have to wait longer than this for its slot is skipped, not queued. */
export const NAKORDONI_MAX_PACE_WAIT_MS = 5_000;
/** After a 429 asking for a long wait, live calls stop for this long at most. */
export const NAKORDONI_MAX_BLOCK_MS = 15 * 60_000;

/** While the daily limit is reached, no call is made until this time (ms since epoch). */
let blockedUntilMs = 0;
const ADVISORY_LOCK_KEY = 915_001;

export interface NakordoniMeteredResult {
  ok: boolean;
  status: number;
  json: unknown;
  fromCache?: boolean;
  stale?: boolean;
}

type SleepFn = (ms: number) => Promise<void>;
type NowFn = () => number;

interface MeteredDeps {
  now: NowFn;
  sleep: SleepFn;
  fetcher: typeof fetch;
  reserveGlobalSlot: (atMs: number) => Promise<number>;
}

const memoryResponseCache = new Map<
  string,
  { json: unknown; expiresAt: number; staleJson: unknown }
>();
const inFlight = new Map<string, Promise<NakordoniMeteredResult>>();

let chain: Promise<unknown> = Promise.resolve();
let lastLocalFireMs = 0;

let deps: MeteredDeps = {
  now: () => Date.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  fetcher: fetch,
  reserveGlobalSlot: reserveNakordoniSlotInDb,
};

let loggedGlobalSlotFallback = false;

function logGlobalSlotFallbackOnce(reason: string): void {
  if (loggedGlobalSlotFallback) return;
  loggedGlobalSlotFallback = true;
  console.warn(
    `[nakordoni] global rate slot unavailable (${reason}); using per-instance throttle only`
  );
}

/** Test-only: swap clock, sleep, fetch, and global slot reservation. */
export function configureNakordoniMeteredForTests(
  partial: Partial<MeteredDeps>
): void {
  deps = { ...deps, ...partial };
}

export function resetNakordoniMeteredForTests(): void {
  memoryResponseCache.clear();
  inFlight.clear();
  chain = Promise.resolve();
  lastLocalFireMs = 0;
  blockedUntilMs = 0;
  loggedGlobalSlotFallback = false;
  deps = {
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    fetcher: fetch,
    reserveGlobalSlot: reserveNakordoniSlotInDb,
  };
}

/** Seeds an expired cache row so 429 retry exhaustion can fall back to stale data. */
export function seedNakordoniStaleCacheForTests(
  path: string,
  json: unknown
): void {
  memoryResponseCache.set(path, {
    json,
    expiresAt: 0,
    staleJson: json,
  });
}

function getApiKey(): string | undefined {
  return process.env.NAKORDONI_API_KEY?.trim();
}

function cacheGet(path: string, now: number): NakordoniMeteredResult | null {
  const row = memoryResponseCache.get(path);
  if (!row) return null;
  if (row.expiresAt > now) {
    return {
      ok: true,
      status: 200,
      json: row.json,
      fromCache: true,
    };
  }
  return null;
}

function cachePut(path: string, json: unknown, now: number): void {
  const expiresAt = now + NAKORDONI_RESPONSE_CACHE_MS;
  const prev = memoryResponseCache.get(path);
  memoryResponseCache.set(path, {
    json,
    expiresAt,
    staleJson: prev?.json ?? json,
  });
}

function staleGet(path: string): unknown | null {
  return memoryResponseCache.get(path)?.staleJson ?? null;
}

function parseRetryAfterMs(header: string | null): number | null {
  if (!header?.trim()) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.ceil(seconds * 1000);
  }
  const date = Date.parse(header);
  if (!Number.isFinite(date)) return null;
  return Math.max(0, date - deps.now());
}

async function reserveNakordoniSlotInDb(nowMs: number): Promise<number> {
  if (!isDatabaseConfigured()) return nowMs;
  try {
    const db = getDb();
    return await db.transaction(async (tx) => {
      await tx.execute(
        sql`select pg_advisory_xact_lock(${ADVISORY_LOCK_KEY})`
      );
      const rows = await tx
        .select()
        .from(nakordoniRate)
        .where(eq(nakordoniRate.id, 1))
        .limit(1);
      const currentNext = rows[0]?.nextSlotMs ?? 0;
      const fireAt = Math.max(nowMs, currentNext);
      const nextSlot = fireAt + NAKORDONI_MIN_GAP_MS;
      if (rows.length === 0) {
        await tx.insert(nakordoniRate).values({ id: 1, nextSlotMs: nextSlot });
      } else {
        await tx
          .update(nakordoniRate)
          .set({ nextSlotMs: nextSlot })
          .where(eq(nakordoniRate.id, 1));
      }
      return fireAt;
    });
  } catch (error) {
    const normalized = normalizeDbError(error);
    const reason =
      normalized.name === "MigrationRequiredError"
        ? "nakordoni_rate migration not applied"
        : normalized instanceof Error
          ? normalized.message
          : "database error";
    logGlobalSlotFallbackOnce(reason);
    return nowMs;
  }
}

/** False when the slot is too far away: the caller answers from what it has. */
async function paceBeforeRequest(): Promise<boolean> {
  const now = deps.now();
  let globalFireAt = now;
  try {
    globalFireAt = await deps.reserveGlobalSlot(now);
  } catch (error) {
    const reason =
      error instanceof Error ? error.message : "database error";
    logGlobalSlotFallbackOnce(reason);
  }
  const localGap = Math.max(0, lastLocalFireMs + NAKORDONI_MIN_GAP_MS - now);
  const globalGap = Math.max(0, globalFireAt - now);
  const wait = Math.max(localGap, globalGap);
  if (wait > NAKORDONI_MAX_PACE_WAIT_MS) return false;
  if (wait > 0) await deps.sleep(wait);
  lastLocalFireMs = deps.now();
  return true;
}

async function httpGetOnce(
  url: string,
  apiKey: string
): Promise<NakordoniMeteredResult & { retryAfterMs: number | null }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await deps.fetcher(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      signal: controller.signal,
      cache: "no-store",
    });
    const json = (await response.json().catch(() => null)) as unknown;
    const bodyOk =
      Boolean(json) &&
      typeof json === "object" &&
      (json as { ok?: boolean }).ok !== false;
    return {
      ok: response.ok && bodyOk,
      status: response.status,
      json,
      retryAfterMs: parseRetryAfterMs(response.headers.get("retry-after")),
    };
  } catch {
    return { ok: false, status: 0, json: null, retryAfterMs: null };
  } finally {
    clearTimeout(timer);
  }
}

async function httpGetWith429Backoff(
  path: string,
  apiKey: string
): Promise<NakordoniMeteredResult> {
  const url = path.startsWith("http")
    ? path
    : `${NAKORDONI_DATA_ROOT}${path.startsWith("/") ? path : `/${path}`}`;
  let backoffMs = 2000;
  for (let attempt = 0; attempt <= MAX_429_RETRIES; attempt++) {
    if (!(await paceBeforeRequest())) {
      return { ok: false, status: 0, json: null };
    }
    const response = await httpGetOnce(url, apiKey);
    if (response.status !== 429 || attempt >= MAX_429_RETRIES) {
      const { retryAfterMs: _r, ...rest } = response;
      void _r;
      return rest;
    }
    const waitMs = response.retryAfterMs ?? backoffMs;
    if (waitMs > NAKORDONI_MAX_PACE_WAIT_MS) {
      // The limit is used up: asking again would only wait for hours. Stop
      // calling for a while and answer from what is cached.
      blockedUntilMs = deps.now() + Math.min(waitMs, NAKORDONI_MAX_BLOCK_MS);
      const stale = staleGet(path);
      return stale != null
        ? { ok: true, status: 200, json: stale, stale: true }
        : { ok: false, status: 429, json: null };
    }
    await deps.sleep(waitMs);
    backoffMs *= 2;
  }
  const stale = staleGet(path);
  if (stale != null) {
    return { ok: true, status: 200, json: stale, stale: true };
  }
  return { ok: false, status: 429, json: null };
}

async function runMetered(path: string): Promise<NakordoniMeteredResult> {
  const apiKey = getApiKey();
  if (!apiKey) return { ok: false, status: 0, json: null };

  const now = deps.now();
  const cached = cacheGet(path, now);
  if (cached) return cached;
  if (now < blockedUntilMs) {
    const stale = staleGet(path);
    return stale != null
      ? { ok: true, status: 200, json: stale, stale: true }
      : { ok: false, status: 429, json: null };
  }

  const result = await httpGetWith429Backoff(path, apiKey);
  if (result.ok && result.json != null && !result.stale) {
    cachePut(path, result.json, deps.now());
  }
  if (!result.ok && result.status === 429) {
    const stale = staleGet(path);
    if (stale != null) {
      return { ok: true, status: 200, json: stale, stale: true };
    }
  }
  return result;
}

function enqueueMetered(path: string): Promise<NakordoniMeteredResult> {
  const existing = inFlight.get(path);
  if (existing) return existing;

  const job = chain.then(() => runMetered(path));
  chain = job.catch(() => {});
  inFlight.set(path, job);
  void job.finally(() => {
    if (inFlight.get(path) === job) inFlight.delete(path);
  });
  return job;
}

/** Metered GET for any Nakordoni API path (v1/v4), shared by cron and borders. */
export function nakordoniMeteredFetch(
  path: string
): Promise<NakordoniMeteredResult> {
  return enqueueMetered(path);
}

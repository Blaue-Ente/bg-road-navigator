import { isDatabaseConfigured } from "@/lib/db";
import type { PlannedRefresh } from "@/lib/planner/nakordoni-budget";
import { runAfterResponse } from "@/lib/server/background";
import { withTimeout } from "@/lib/server/with-timeout";
import {
  addNakordoniBudget,
  claimNakordoniSlot,
  readNakordoniBudget,
  writeNakordoniCache,
} from "@/lib/nakordoni/cache-store";
import { nakordoniGet, type NakordoniCallResult } from "@/lib/nakordoni/client";
import { liveBorderPairs } from "@/lib/nakordoni/corridor";
import { fetchOne } from "@/lib/nakordoni/refresh";

/** Live queues are fetched again at most this often, for all servers together. */
export const LIVE_REFRESH_INTERVAL_MS = 20 * 60 * 1000;
/** No live refresh once the day's heavy calls (cron included) would pass this. */
export const LIVE_REFRESH_HEAVY_CAP = 170;
/** A server checks the shared slot at most this often. */
const LOCAL_CHECK_MS = 60 * 1000;
/** A reader waits this long for a due refresh; after that it answers with what is there. */
const READER_WAIT_MS = 2_500;
const LOCK_KEY = "lock:live-refresh";

/**
 * One call per neighbour brings every crossing to it for a single heavy unit
 * (a multi call costs one unit per checkpoint). Approved markets only.
 */
export function liveRefreshCalls(): PlannedRefresh[] {
  return liveBorderPairs().map((pair) => ({
    key: `border:${pair.origin}:${pair.destination}:${pair.crossingType}`,
    kind: "border",
    quota: "heavy",
    units: 1,
  }));
}

export interface LiveRefreshDeps {
  apiKey?: string | null;
  databaseConfigured?: boolean;
  claim?: (key: string, intervalMs: number, now: Date) => Promise<boolean>;
  readBudget?: (day: string) => Promise<{ cheap: number; heavy: number }>;
  addBudget?: (day: string, cheap: number, heavy: number) => Promise<void>;
  get?: (path: string) => Promise<NakordoniCallResult>;
  writeCache?: typeof writeNakordoniCache;
}

export interface LiveRefreshResult {
  skipped?: "no_api_key" | "no_database" | "not_due" | "budget";
  fetched: number;
  heavy_units: number;
}

/** One shared refresh of the live queues, if it is due and the day's budget allows it. */
export async function refreshLiveQueues(
  now = new Date(),
  deps: LiveRefreshDeps = {}
): Promise<LiveRefreshResult> {
  const apiKey =
    deps.apiKey === undefined ? process.env.NAKORDONI_API_KEY?.trim() : deps.apiKey?.trim();
  if (!apiKey) return { skipped: "no_api_key", fetched: 0, heavy_units: 0 };
  if (!(deps.databaseConfigured ?? isDatabaseConfigured())) {
    return { skipped: "no_database", fetched: 0, heavy_units: 0 };
  }
  const claim = deps.claim ?? claimNakordoniSlot;
  const readBudget = deps.readBudget ?? readNakordoniBudget;
  const addBudget = deps.addBudget ?? addNakordoniBudget;
  const get = deps.get ?? ((path: string) => nakordoniGet(path));
  const writeCache = deps.writeCache ?? writeNakordoniCache;

  if (!(await claim(LOCK_KEY, LIVE_REFRESH_INTERVAL_MS, now))) {
    return { skipped: "not_due", fetched: 0, heavy_units: 0 };
  }
  const day = now.toISOString().slice(0, 10);
  let used = (await readBudget(day)).heavy;
  let fetched = 0;
  let heavy = 0;
  for (const call of liveRefreshCalls()) {
    if (used + call.units > LIVE_REFRESH_HEAVY_CAP) {
      return { skipped: fetched === 0 ? "budget" : undefined, fetched, heavy_units: heavy };
    }
    const outcome = await fetchOne(call, now, get, writeCache);
    if (outcome.kind === "quota") break;
    if (outcome.kind !== "ok") continue;
    await addBudget(day, 0, call.units);
    used += call.units;
    heavy += call.units;
    fetched += 1;
  }
  return { fetched, heavy_units: heavy };
}

let lastLocalCheck = 0;
let running: Promise<unknown> | null = null;

/**
 * Called before the stored readings are read. When a refresh is due it starts
 * one and waits for it a moment, so this reader already gets fresh numbers; a
 * slow one goes on after the response.
 */
export async function ensureLiveQueues(
  now = new Date(),
  refresh: (now: Date) => Promise<unknown> = refreshLiveQueues
): Promise<void> {
  if (!running) {
    if (now.getTime() - lastLocalCheck < LOCAL_CHECK_MS) return;
    lastLocalCheck = now.getTime();
    const run = refresh(now)
      .catch((error) => console.error("[nakordoni live refresh] failed:", error))
      .finally(() => {
        running = null;
      });
    running = run;
    runAfterResponse(() => run, "nakordoni live refresh");
  }
  await withTimeout<unknown>(running, READER_WAIT_MS, null);
}

export function resetLiveRefreshForTests(): void {
  lastLocalCheck = 0;
  running = null;
}

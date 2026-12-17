import { NAKORDONI_BY_CROSSING } from "@/lib/constants/nakordoni-checkpoints";
import { isDatabaseConfigured } from "@/lib/db";
import { multiCallUnits, type PlannedRefresh } from "@/lib/planner/nakordoni-budget";
import { runAfterResponse } from "@/lib/server/background";
import {
  addNakordoniBudget,
  claimNakordoniSlot,
  readNakordoniBudget,
  writeNakordoniCache,
} from "@/lib/nakordoni/cache-store";
import { nakordoniGet, type NakordoniCallResult } from "@/lib/nakordoni/client";
import { isCrossingLicensed } from "@/lib/nakordoni/markets";
import { fetchOne } from "@/lib/nakordoni/refresh";

/** Live queues are fetched again at most this often, for all servers together. */
export const LIVE_REFRESH_INTERVAL_MS = 90 * 60 * 1000;
/** No live refresh once the day's heavy calls (cron included) would pass this. */
export const LIVE_REFRESH_HEAVY_CAP = 150;
/** A server checks the shared slot at most this often. */
const LOCAL_CHECK_MS = 5 * 60 * 1000;
const LOCK_KEY = "lock:live-refresh";

/** Licensed crossings only (terms: approved markets), in batches of 5 (ticket #433). */
export function liveRefreshCalls(): PlannedRefresh[] {
  const ppids = Object.entries(NAKORDONI_BY_CROSSING)
    .filter(([crossingId]) => isCrossingLicensed(crossingId))
    .map(([, cfg]) => cfg.ppid);
  const calls: PlannedRefresh[] = [];
  for (let i = 0; i < ppids.length; i += 5) {
    const batch = ppids.slice(i, i + 5);
    calls.push({
      key: `queue:${batch.join(",")}`,
      kind: "queue",
      quota: "heavy",
      units: multiCallUnits(batch.length, 2),
    });
  }
  return calls;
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

/** Called by page reads: starts a refresh after the response, never blocks it. */
export function scheduleLiveRefresh(now = new Date()): void {
  if (now.getTime() - lastLocalCheck < LOCAL_CHECK_MS) return;
  lastLocalCheck = now.getTime();
  runAfterResponse(() => refreshLiveQueues(now), "nakordoni live refresh");
}

export function resetLiveRefreshForTests(): void {
  lastLocalCheck = 0;
}

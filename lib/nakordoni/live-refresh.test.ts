import { describe, expect, it } from "vitest";
import { CURRENT_WAIT_MAX_AGE_MS } from "@/lib/borders/freshness";
import { NAKORDONI_SOFT_CAP } from "@/lib/planner/nakordoni-budget";
import {
  ensureLiveQueues,
  LIVE_REFRESH_HEAVY_CAP,
  LIVE_REFRESH_INTERVAL_MS,
  resetLiveRefreshForTests,
  liveRefreshCalls,
  refreshLiveQueues,
} from "@/lib/nakordoni/live-refresh";

const okMulti = {
  ok: true,
  status: 200,
  json: { ok: true, data: { id_390: { queue: { wait_min: 12, queue_now: 30 } } } },
};

function deps(overrides: Record<string, unknown> = {}) {
  const calls: string[] = [];
  const budget: number[] = [];
  return {
    calls,
    budget,
    deps: {
      apiKey: "k",
      databaseConfigured: true,
      claim: async () => true,
      readBudget: async () => ({ cheap: 0, heavy: 23 }),
      addBudget: async (_day: string, _cheap: number, heavy: number) => {
        budget.push(heavy);
      },
      get: async (path: string) => {
        calls.push(path);
        return okMulti;
      },
      writeCache: async () => undefined,
      ...overrides,
    },
  };
}

describe("live refresh", () => {
  it("asks one cheap call per approved neighbour with a border control", () => {
    // No Romania or Greece (no control), no North Macedonia (not approved).
    expect(liveRefreshCalls().map((c) => c.key)).toEqual(["border:12:13:4", "border:12:14:4"]);
    expect(liveRefreshCalls().every((c) => c.units === 1)).toBe(true);
  });

  it("keeps a whole day of refreshes, with the forecasts, inside the 200 calls", () => {
    const rounds = (24 * 60 * 60_000) / LIVE_REFRESH_INTERVAL_MS;
    expect(rounds * liveRefreshCalls().length).toBeLessThanOrEqual(LIVE_REFRESH_HEAVY_CAP);
    expect(LIVE_REFRESH_INTERVAL_MS).toBeLessThan(CURRENT_WAIT_MAX_AGE_MS);
    expect(LIVE_REFRESH_HEAVY_CAP + 20).toBeLessThanOrEqual(NAKORDONI_SOFT_CAP.heavy);
  });

  it("lets a reader wait for a due refresh, one for all simultaneous readers", async () => {
    resetLiveRefreshForTests();
    let calls = 0;
    let done = false;
    const refresh = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      done = true;
    };
    const now = new Date("2026-12-23T12:00:00Z");
    await Promise.all([ensureLiveQueues(now, refresh), ensureLiveQueues(now, refresh)]);
    expect(done).toBe(true);
    await ensureLiveQueues(new Date(now.getTime() + 30_000), refresh);
    expect(calls).toBe(1);
  });

  it("does nothing when another server refreshed recently", async () => {
    const t = deps({ claim: async () => false });
    const result = await refreshLiveQueues(new Date(), t.deps);
    expect(result.skipped).toBe("not_due");
    expect(t.calls).toHaveLength(0);
  });

  it("counts every call in the daily budget", async () => {
    const t = deps();
    const result = await refreshLiveQueues(new Date(), t.deps);
    expect(t.calls.length).toBe(liveRefreshCalls().length);
    expect(t.budget.reduce((a, b) => a + b, 0)).toBe(result.heavy_units);
  });

  it("stops at the daily cap", async () => {
    const t = deps({ readBudget: async () => ({ cheap: 0, heavy: LIVE_REFRESH_HEAVY_CAP }) });
    const result = await refreshLiveQueues(new Date(), t.deps);
    expect(result.skipped).toBe("budget");
    expect(t.calls).toHaveLength(0);
  });
});

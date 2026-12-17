import { describe, expect, it } from "vitest";
import {
  LIVE_REFRESH_HEAVY_CAP,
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
  it("asks only for licensed crossings, at most 5 per call", () => {
    const all = liveRefreshCalls().flatMap((c) => c.key.slice("queue:".length).split(","));
    expect(liveRefreshCalls().every((c) => c.key.split(",").length <= 5)).toBe(true);
    // Kulata (GR), Gyueshevo and Zlatarevo (MK) are not approved markets.
    expect(all).not.toContain("id_484");
    expect(all).not.toContain("id_400");
    expect(all).not.toContain("id_403");
    expect(all).toContain("id_390");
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
    const t = deps({ readBudget: async () => ({ cheap: 0, heavy: LIVE_REFRESH_HEAVY_CAP - 1 }) });
    const result = await refreshLiveQueues(new Date(), t.deps);
    expect(result.skipped).toBe("budget");
    expect(t.calls).toHaveLength(0);
  });
});

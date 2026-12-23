import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  next: vi.fn(),
  refresh: vi.fn(),
  purge: vi.fn(async () => 0),
  prune: vi.fn(),
  hatarinfo: vi.fn(async () => null),
  datex: vi.fn(async () => null),
  expire: vi.fn(),
}));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => unknown) => fn,
  revalidateTag: m.expire,
}));
vi.mock("@/lib/db", () => ({ isDatabaseConfigured: () => true }));
vi.mock("@/lib/db/push", () => ({ pruneSent: m.prune }));
vi.mock("@/lib/borders/hatarinfo", () => ({ loadHatarinfo: m.hatarinfo }));
vi.mock("@/lib/hazards/datex", () => ({ loadDatexSnapshot: m.datex }));
vi.mock("@/lib/nakordoni/cache-store", () => ({ purgeExpiredOsmCache: m.purge }));
vi.mock("@/lib/nakordoni/refresh", () => ({
  nextNakordoniRunAt: m.next,
  refreshNakordoniCache: m.refresh,
}));

import { GET } from "@/app/api/cron/nakordoni/route";

const call = (agent = "curl/8") =>
  GET(new Request("http://localhost/api/cron/nakordoni", { headers: { "user-agent": agent } }));
const later = () => new Date(Date.now() + 60 * 60 * 1000);

describe("nakordoni job", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.refresh.mockResolvedValue({ ok: true, planned: 0 });
  });

  it("answers at once and touches nothing while every row is fresh", async () => {
    const next = later();
    m.next.mockResolvedValue(next);
    expect(await (await call()).json()).toEqual({
      ok: true,
      skipped: "not_due",
      next_run_at: next.toISOString(),
    });
    for (const fn of [m.refresh, m.purge, m.prune, m.hatarinfo, m.datex, m.expire]) {
      expect(fn).not.toHaveBeenCalled();
    }
  });

  it("runs when something is due and then works out the next time again", async () => {
    m.next.mockResolvedValue(new Date(Date.now() - 1000));
    expect((await call()).status).toBe(200);
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(m.expire).toHaveBeenCalledWith("nakordoni-next-run", { expire: 0 });
  });

  it("always does Vercel's daily run, with the clean-up", async () => {
    m.next.mockResolvedValue(later());
    await call("vercel-cron/1.0");
    expect(m.refresh).toHaveBeenCalledTimes(1);
    expect(m.purge).toHaveBeenCalledTimes(1);
  });

  it("runs when the next time cannot be read, and forgets it after a failure", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    m.next.mockRejectedValue(new Error("database away"));
    m.refresh.mockRejectedValue(new Error("database away"));
    expect((await call()).status).toBe(500);
    expect(m.expire).toHaveBeenCalledTimes(1);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  next: vi.fn(),
  due: vi.fn(),
  markSent: vi.fn(),
  prune: vi.fn(),
  expire: vi.fn(),
}));

vi.mock("next/cache", () => ({
  unstable_cache: (fn: () => unknown) => fn,
  revalidateTag: m.expire,
}));
vi.mock("@/lib/db", () => ({ isDatabaseConfigured: () => true }));
vi.mock("@/lib/db/push", () => ({
  nextPendingPushAt: m.next,
  duePushes: m.due,
  markSent: m.markSent,
  pruneSent: m.prune,
  dropSubscription: vi.fn(),
}));
vi.mock("@/lib/push/send", () => ({
  vapidConfigured: () => true,
  sendPush: async () => "sent",
}));

import { GET } from "@/app/api/cron/push-due/route";

const call = async () => (await GET(new Request("http://localhost/api/cron/push-due"))).json();

describe("push-due", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([null, new Date(Date.now() + 60_000)])(
    "leaves the database alone when nothing is due (%s)",
    async (next) => {
      m.next.mockResolvedValue(next);
      expect(await call()).toMatchObject({ ok: true, due: 0 });
      expect(m.due).not.toHaveBeenCalled();
      expect(m.prune).not.toHaveBeenCalled();
      expect(m.expire).not.toHaveBeenCalled();
    }
  );

  it("sends what is due and then looks up the next time again", async () => {
    m.next.mockResolvedValue(new Date(Date.now() - 1000));
    m.due.mockResolvedValue([{ id: "a", endpoint: "e" }]);
    expect(await call()).toMatchObject({ due: 1, sent: 1 });
    expect(m.markSent).toHaveBeenCalledWith(["a"], expect.any(Date));
    expect(m.expire).toHaveBeenCalledWith("push-next-due", { expire: 0 });
  });
});

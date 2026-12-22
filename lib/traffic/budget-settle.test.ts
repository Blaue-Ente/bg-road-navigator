import { expect, it, vi } from "vitest";

const writes: number[] = [];
vi.mock("@/lib/db", () => ({
  isDatabaseConfigured: () => true,
  getDb: () => ({
    insert: () => ({
      values: (row: { payload: { count: number } }) => ({
        onConflictDoUpdate: async () => void writes.push(row.payload.count),
      }),
    }),
    select: () => ({ from: () => ({ where: async () => [{ total: 0 }] }) }),
  }),
}));

import { noteCall, refreshBudget, settleBudget } from "@/lib/traffic/provider-budget";

it("writes a few tiles down once, before the server can go to sleep", async () => {
  await refreshBudget("flow");
  for (let i = 0; i < 4; i += 1) void noteCall("flow");
  expect(writes).toEqual([]);
  await Promise.all([1, 2, 3, 4].map(() => settleBudget("flow", 5)));
  expect(writes).toEqual([4]);
});

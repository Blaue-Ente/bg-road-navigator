import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ isDatabaseConfigured: () => false, getDb: () => { throw new Error("no db"); } }));

import {
  flowBudgetAllows,
  flowCallsToday,
  noteFlowCall,
  resetFlowBudgetForTests,
} from "@/lib/traffic/flow-budget";

const T0 = Date.parse("2026-12-18T10:00:00Z");

describe("flow budget without a database", () => {
  beforeEach(() => resetFlowBudgetForTests());

  it("counts calls and stops at the limit", async () => {
    for (let i = 0; i < 3; i += 1) await noteFlowCall(T0 + i);
    expect(flowCallsToday(T0 + 10)).toBe(3);
    expect(flowBudgetAllows(4, T0 + 10)).toBe(true);
    expect(flowBudgetAllows(3, T0 + 10)).toBe(false);
  });

  it("starts again at zero on a new UTC day", async () => {
    await noteFlowCall(T0);
    expect(flowCallsToday(Date.parse("2026-12-19T00:00:01Z"))).toBe(0);
  });
});

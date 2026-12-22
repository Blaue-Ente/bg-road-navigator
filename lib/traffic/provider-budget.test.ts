import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ isDatabaseConfigured: () => false, getDb: () => { throw new Error("no db"); } }));

import {
  budgetAllows,
  callsThisMonth,
  monthlyLimit,
  noteCall,
  noteRefusal,
  releasedSoFar,
  resetBudgetsForTests,
} from "@/lib/traffic/provider-budget";

const at = (iso: string) => Date.parse(iso);
const DAY_1 = at("2026-12-01T10:00:00Z");

describe("provider budget", () => {
  beforeEach(() => resetBudgetsForTests());

  it("stays under TomTom's free monthly calls unless told otherwise", () => {
    expect(monthlyLimit("flow", {})).toBeLessThan(200_000);
    expect(monthlyLimit("incidents", {})).toBeLessThan(2_500);
    expect(monthlyLimit("search", {})).toBeLessThan(2_500);
    expect(monthlyLimit("incidents", { TOMTOM_INCIDENTS_MONTHLY_LIMIT: "90000" })).toBe(90_000);
    expect(monthlyLimit("incidents", { TOMTOM_INCIDENTS_MONTHLY_LIMIT: "x" })).toBe(2_250);
  });

  it("lets the month out day by day, all of it by the end", () => {
    expect(releasedSoFar(3_100, DAY_1)).toBe(300);
    expect(releasedSoFar(3_100, at("2026-12-10T00:00:00Z"))).toBe(1_200);
    expect(releasedSoFar(3_100, at("2026-12-31T23:59:00Z"))).toBe(3_100);
  });

  it("stops when the days so far are used up and goes on the next day", async () => {
    const released = releasedSoFar(2_250, DAY_1);
    for (let i = 0; i < released; i += 1) await noteCall("incidents", DAY_1 + i);
    expect(callsThisMonth("incidents", DAY_1 + released)).toBe(released);
    expect(budgetAllows("incidents", DAY_1 + released)).toBe(false);
    expect(budgetAllows("incidents", DAY_1 + 86_400_000)).toBe(true);
    // The other products have their own count.
    expect(budgetAllows("search", DAY_1 + released)).toBe(true);
  });

  it("starts again at zero in a new month", async () => {
    await noteCall("flow", DAY_1);
    expect(callsThisMonth("flow", at("2027-01-01T00:00:01Z"))).toBe(0);
  });

  it("pauses for an hour after 403 and ten minutes after 429, not after other errors", () => {
    noteRefusal("flow", 500, DAY_1);
    expect(budgetAllows("flow", DAY_1)).toBe(true);
    noteRefusal("flow", 429, DAY_1);
    expect(budgetAllows("flow", DAY_1 + 9 * 60_000)).toBe(false);
    expect(budgetAllows("flow", DAY_1 + 11 * 60_000)).toBe(true);
    noteRefusal("flow", 403, DAY_1);
    expect(budgetAllows("flow", DAY_1 + 59 * 60_000)).toBe(false);
    expect(budgetAllows("flow", DAY_1 + 61 * 60_000)).toBe(true);
  });

  it("counts HERE but never stops it", async () => {
    for (let i = 0; i < 20_000; i += 1) await noteCall("here", DAY_1);
    expect(budgetAllows("here", DAY_1)).toBe(true);
  });
});

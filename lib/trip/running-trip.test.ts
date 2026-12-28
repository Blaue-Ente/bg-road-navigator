import { describe, expect, it } from "vitest";
import { parseRunning, RESUME_MAX_MS } from "@/lib/trip/running-trip";

const NOW = Date.UTC(2026, 11, 28, 12);
const row = { startedAtMs: NOW - 3_600_000, seenMs: NOW - 60_000, to: "Istanbul" };

describe("parseRunning", () => {
  it("reads a trip that was under way", () => {
    expect(parseRunning(JSON.stringify(row), NOW)).toEqual(row);
  });

  it("forgets one that was left long ago", () => {
    expect(parseRunning(JSON.stringify({ ...row, seenMs: NOW - RESUME_MAX_MS - 1 }), NOW)).toBeNull();
  });

  it("ignores anything else", () => {
    for (const raw of [null, "", "{", "null", "[]", JSON.stringify({ to: "x" })]) {
      expect(parseRunning(raw, NOW)).toBeNull();
    }
  });
});

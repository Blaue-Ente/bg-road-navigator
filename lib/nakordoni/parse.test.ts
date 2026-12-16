import { describe, expect, it } from "vitest";
import { parseMultiQueues, parseObservedAt } from "@/lib/nakordoni/parse";

describe("Nakordoni times", () => {
  it("reads a time without an offset as the checkpoint's local clock", () => {
    // Winter: Sofia and Bucharest are UTC+2.
    expect(parseObservedAt("2026-12-16 07:35:55")).toBe("2026-12-16T05:35:55.000Z");
    expect(parseObservedAt("2026-12-16 07:35:55", "Europe/Bucharest")).toBe("2026-12-16T05:35:55.000Z");
    // Summer: UTC+3.
    expect(parseObservedAt("2026-07-01 12:00:00")).toBe("2026-07-01T09:00:00.000Z");
  });

  it("keeps times that carry an offset and epoch seconds as they are", () => {
    expect(parseObservedAt("2026-12-16T07:35:55Z")).toBe("2026-12-16T07:35:55.000Z");
    expect(parseObservedAt("2026-12-16T07:35:55+02:00")).toBe("2026-12-16T05:35:55.000Z");
    expect(parseObservedAt(1797399355)).toBe("2026-12-16T05:35:55.000Z");
  });

  it("takes the epoch timestamp over the local datetime in a queue block", () => {
    const rows = parseMultiQueues({
      id_289: {
        queue: { wait_min: 4, updated_at: "2026-12-16 07:35:55" },
        update_info: {
          datetime: "2026-12-16 07:35:55",
          timezone: "Europe/Bucharest",
          timestamp: 1797399355,
        },
      },
    });
    expect(rows[0]?.observedAt).toBe("2026-12-16T05:35:55.000Z");
  });
});

import { describe, expect, it } from "vitest";
import { priceDateLabel } from "@/lib/fuel/price-date";

describe("when a price was read", () => {
  const now = new Date(2026, 11, 21, 21, 0);
  const at = (...parts: [number, number, number, number, number]) => new Date(...parts).toISOString();

  it("shows the time only for today", () => {
    expect(priceDateLabel(at(2026, 11, 21, 14, 30), "en-GB", now)).toBe("14:30");
    expect(priceDateLabel(at(2026, 11, 20, 23, 59), "en-GB", now)).toBe("20 December");
    expect(priceDateLabel(at(2026, 11, 16, 9, 49), "bg-BG", now)).toBe("16 декември");
    expect(priceDateLabel(at(2025, 11, 16, 9, 49), "en-GB", now)).toBe("16 December 2025");
  });

  it("is null without a usable date", () => {
    expect(priceDateLabel(undefined, "bg-BG", now)).toBeNull();
    expect(priceDateLabel("x", "bg-BG", now)).toBeNull();
  });
});

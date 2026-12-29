import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRegionalRates } from "@/lib/api-clients/frankfurter";

afterEach(() => vi.unstubAllGlobals());

describe("regional rates", () => {
  it("keeps each rate with its day and leaves out what is no rate", async () => {
    vi.stubGlobal("fetch", async () =>
      Response.json([
        { date: "2026-12-29", base: "EUR", quote: "ALL", rate: 89.27 },
        { date: "2026-12-28", base: "EUR", quote: "RSD", rate: 117.6 },
        { date: "2026-12-29", base: "EUR", quote: "MKD", rate: 0 },
        { date: "2026-12-29", base: "EUR", quote: "USD", rate: 1.07 },
      ])
    );
    expect(await fetchRegionalRates()).toEqual({
      rates: { ALL: 89.27, RSD: 117.6 },
      dates: { ALL: "2026-12-29", RSD: "2026-12-28" },
    });
  });

  it("is empty when the source is down", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("down");
    });
    expect(await fetchRegionalRates()).toEqual({ rates: {}, dates: {} });
  });
});

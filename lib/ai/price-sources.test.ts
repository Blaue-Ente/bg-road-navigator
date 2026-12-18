import { describe, expect, it } from "vitest";
import { priceSources, stopFacts } from "@/lib/ai/trip-guide-input";
import type { PlanStop } from "@/lib/planner/types";

describe("Fuelo source in the AI text facts", () => {
  it("lists Fuelo.net when a station price or a country average comes from Fuelo", () => {
    expect(priceSources({ stops: [{ price: { source: "fuelo" } }] })).toEqual(["Fuelo.net"]);
    expect(
      priceSources({ stops: [{ price: null }], fuel_averages: [{ source: "fuelo" }] })
    ).toEqual(["Fuelo.net"]);
    expect(
      priceSources({ stops: [{ price: { source: "e-control" } }], fuel_averages: [{ source: "ec-oil-bulletin" }] })
    ).toEqual([]);
  });

  it("names the source next to a Fuelo station price", () => {
    const stop = {
      reason: null,
      brand: null,
      price_label_bg: "1,489 €/л",
      price_source_label_bg: "Данни: Fuelo.net · обновена преди 2 ч",
      price_delta_label_bg: null,
      average_label_bg: null,
      price: { amount: 1.489, currency: "EUR", unit: "L", source: "fuelo", observed_at: "2026-12-18T06:00:00Z" },
      flags: [],
      dwell_min: null,
      sleep_min: null,
    } as unknown as PlanStop;
    expect(stopFacts(stop)).toContain("station price source: Fuelo.net");
  });
});

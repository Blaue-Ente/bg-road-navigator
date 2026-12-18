import { describe, expect, it } from "vitest";
import {
  fillCostEur,
  pickPlace,
  type AnnotatedPlace,
} from "@/lib/planner/pick-place";
import { DEFAULT_TRIP_PREFERENCES } from "@/lib/planner/preferences";

function station(id: string, priceAmount: number | null, detourKm: number): AnnotatedPlace {
  return {
    id,
    name: `Station ${id}`,
    brand: null,
    lat: 42.5,
    lng: 24,
    kind: "fuel",
    motorwayService: false,
    tags: {},
    alongM: null,
    distM: null,
    source: "poi",
    alongKm: 80,
    detourKm,
    priceAmount,
    nationalAvgPerL: 1.6,
    priceBasis: priceAmount == null ? null : "official",
    priceSource: priceAmount == null ? null : "fuelo",
    observedAt: null,
    savingsEur: null,
  } as AnnotatedPlace;
}

const cheapest = { ...DEFAULT_TRIP_PREFERENCES, fuel_stop: "detour" as const, max_detour_min: 15 };

describe("cheapest fuel within the detour", () => {
  it("counts the fuel burnt driving to the station and back", () => {
    // 40 L + 2 × 5 km × 6 L/100 km = 40.6 L at 1.50 €
    expect(fillCostEur(station("a", 1.5, 5), 40, 6)).toBeCloseTo(60.9, 5);
    expect(fillCostEur(station("b", null, 0), 40, 6)).toBeNull();
  });

  it("takes the cheaper full tank even a few km off the road", () => {
    const places = [station("road", 1.62, 0.1), station("town", 1.49, 4), station("unknown", null, 0.2)];
    const chosen = pickPlace(places, cheapest, {
      kinds: ["fuel"],
      windowStartKm: 60,
      windowEndKm: 100,
      costOf: (place) => fillCostEur(place, 40, 6),
    });
    expect(chosen?.id).toBe("town");
  });

  it("keeps the station on the road when the detour eats the saving", () => {
    // 0.01 € cheaper per litre does not pay for 2 × 4.5 km of driving.
    const places = [station("road", 1.5, 0.1), station("town", 1.49, 4.5)];
    const chosen = pickPlace(places, cheapest, {
      kinds: ["fuel"],
      windowStartKm: 60,
      windowEndKm: 100,
      costOf: (place) => fillCostEur(place, 40, 6),
    });
    expect(chosen?.id).toBe("road");
  });

  it("never picks a station beyond the chosen detour", () => {
    const places = [station("road", 1.6, 0.1), station("far", 1.2, 9)];
    const chosen = pickPlace(places, cheapest, {
      kinds: ["fuel"],
      windowStartKm: 60,
      windowEndKm: 100,
      costOf: (place) => fillCostEur(place, 40, 6),
    });
    expect(chosen?.id).toBe("road");
  });
});

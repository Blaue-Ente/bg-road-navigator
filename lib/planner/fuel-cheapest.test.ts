import { describe, expect, it } from "vitest";
import {
  cheapestOf,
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

describe("the note that a station is the cheapest known nearby", () => {
  const window = { windowStartKm: 60, windowEndKm: 100 };

  it("counts the known prices around, also when all are above the country average", () => {
    const chosen = station("a", 1.898, 0.1);
    const places = [chosen, station("b", 1.898, 2.4), station("c", 1.912, 0.1), station("d", null, 0.3)];
    expect(cheapestOf(chosen, places, cheapest, window)).toBe(3);
  });

  it("says nothing when another station asks less, or none can be compared", () => {
    const chosen = station("a", 1.62, 0.1);
    expect(cheapestOf(chosen, [chosen, station("b", 1.61, 4)], cheapest, window)).toBeNull();
    expect(cheapestOf(chosen, [chosen, station("b", null, 1)], cheapest, window)).toBeNull();
    expect(cheapestOf(station("x", null, 0), [station("b", 1.6, 1)], cheapest, window)).toBeNull();
  });

  it("counts the two sides of one motorway station once and skips stations out of reach", () => {
    const chosen = { ...station("a", 1.898, 0.1), name: "MobilPetrol" };
    const twin = { ...station("b", 1.898, 0.1), name: "MobilPetrol" };
    const far = { ...station("c", 1.5, 0.1), alongKm: 200 };
    const offRoad = station("d", 1.5, 30);
    expect(cheapestOf(chosen, [chosen, twin, far, offRoad], cheapest, window)).toBeNull();
    expect(cheapestOf(chosen, [chosen, twin, station("e", 1.9, 1)], cheapest, window)).toBe(2);
  });
});

import { describe, expect, it } from "vitest";
import {
  countPriced,
  sortByDistance,
  sortByPrice,
  sortFuelChoices,
  sortFuelFor,
  withDistanceFrom,
} from "@/lib/fuel/sort";
import type { FuelStation } from "@/types/fuel.types";

const station = (id: string, distance_km: number, prices: FuelStation["prices"] = {}): FuelStation => ({
  id,
  name: id,
  brand: id,
  coords: { lng: 23.3, lat: 42.7 },
  prices,
  open: "unknown",
  distance_km,
  payment_methods: [],
});
const ids = (list: FuelStation[]) => list.map((s) => s.id);

describe("fuel list order", () => {
  const list = [
    station("far-cheap", 9, { diesel: 1.2 }),
    station("near-none", 1),
    station("mid-dear", 4, { diesel: 1.4, lpg: 0.6 }),
    station("mid-cheap", 5, { diesel: 1.2 }),
    station("nearest-none", 0.5),
  ];

  it("sorts by distance and leaves the given list alone", () => {
    expect(ids(sortByDistance(list))).toEqual([
      "nearest-none", "near-none", "mid-dear", "mid-cheap", "far-cheap",
    ]);
    expect(list[0]!.id).toBe("far-cheap");
  });

  it("puts the cheapest first, ties by distance, no price last", () => {
    expect(ids(sortByPrice(list, "diesel"))).toEqual([
      "mid-cheap", "far-cheap", "mid-dear", "nearest-none", "near-none",
    ]);
    expect(ids(sortByPrice(list, "lpg"))[0]).toBe("mid-dear");
    expect(countPriced(list, "diesel")).toBe(3);
    expect(countPriced(list, "petrol95")).toBe(0);
  });

  it("measures from the driver when the position is known", () => {
    const from = { lng: 23.3, lat: 42.8 };
    expect(withDistanceFrom([station("a", 99)], from)[0]!.distance_km).toBeCloseTo(11.12, 1);
    expect(withDistanceFrom([station("a", 99)], null)[0]!.distance_km).toBe(99);
  });
});

describe("which fuel's price counts", () => {
  it("follows the pick, then the car, then diesel, within the filter", () => {
    expect(sortFuelFor({ picked: "lpg", filtered: [], vehicle: "petrol" })).toBe("lpg");
    expect(sortFuelFor({ picked: "diesel", filtered: ["lpg"], vehicle: "petrol" })).toBe("lpg");
    expect(sortFuelFor({ picked: null, filtered: ["cng"], vehicle: "petrol" })).toBe("petrol95");
    expect(sortFuelFor({ picked: null, filtered: [], vehicle: "electric" })).toBe("diesel");
    expect(sortFuelFor({ picked: null, filtered: [] })).toBe("diesel");
    expect(sortFuelFor({ picked: null, filtered: ["petrol95", "lpg"], vehicle: "lpg" })).toBe("lpg");
  });

  it("offers only the filtered fuels, or all when none has a price column", () => {
    expect(sortFuelChoices(["lpg", "diesel"])).toEqual(["diesel", "lpg"]);
    expect(sortFuelChoices(["cng"])).toEqual(["diesel", "petrol95", "lpg"]);
  });
});

import { haversineKm } from "@/lib/geo/haversine";
import type { VehicleFuel } from "@/lib/vehicles/types";
import type { FuelStation, FuelTypeCode } from "@/types/fuel.types";

export type FuelSortBy = "distance" | "price";

/** The fuels whose price the station card shows, so the order can be checked by eye. */
export const SORT_FUELS = ["diesel", "petrol95", "lpg"] as const;
export type SortFuel = (typeof SORT_FUELS)[number];

const VEHICLE_SORT_FUEL: Partial<Record<VehicleFuel, SortFuel>> = {
  diesel: "diesel",
  petrol: "petrol95",
  lpg: "lpg",
};

/** The fuels the order can use: those of the filter, or all of them. */
export function sortFuelChoices(filtered: FuelTypeCode[]): SortFuel[] {
  const offered = SORT_FUELS.filter((code) => filtered.includes(code));
  return offered.length > 0 ? offered : [...SORT_FUELS];
}

/**
 * Whose price orders the list: the driver's own pick, the car's fuel, or
 * diesel; when the fuel filter leaves that one out, the first filtered fuel.
 */
export function sortFuelFor({
  picked,
  filtered,
  vehicle,
}: {
  picked: SortFuel | null;
  filtered: FuelTypeCode[];
  vehicle?: VehicleFuel | null;
}): SortFuel {
  const choices = sortFuelChoices(filtered);
  const own = picked ?? (vehicle ? VEHICLE_SORT_FUEL[vehicle] : undefined) ?? "diesel";
  return choices.includes(own) ? own : choices[0]!;
}

/**
 * Straight-line distance from the driver. The API measures from the middle of
 * the searched box (or from a point on the route), which can be some way off.
 */
export function withDistanceFrom<
  T extends { coords: { lng: number; lat: number }; distance_km: number },
>(stations: T[], from: { lng: number; lat: number } | null): T[] {
  if (!from) return stations;
  return stations.map((station) => ({
    ...station,
    distance_km: haversineKm(from, station.coords),
  }));
}

export function sortByDistance<T extends { distance_km: number }>(stations: T[]): T[] {
  return [...stations].sort((a, b) => a.distance_km - b.distance_km);
}

/** Cheapest first; the same price by distance; stations without this price last. */
export function sortByPrice(stations: FuelStation[], fuel: SortFuel): FuelStation[] {
  return [...stations].sort((a, b) => {
    const pa = a.prices[fuel];
    const pb = b.prices[fuel];
    if (pa == null || pb == null) {
      if (pa == null && pb == null) return a.distance_km - b.distance_km;
      return pa == null ? 1 : -1;
    }
    return pa - pb || a.distance_km - b.distance_km;
  });
}

export function countPriced(stations: FuelStation[], fuel: SortFuel): number {
  return stations.filter((station) => station.prices[fuel] != null).length;
}

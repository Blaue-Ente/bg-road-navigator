import { compareFuelStops } from "@/lib/fuel-prices/bands";
import { distanceToPolylineKm, lineLengthKm } from "@/lib/planner/line";
import { flagBias } from "@/lib/planner/flag-score";
import {
  detourLimitKm,
  placePreferenceScore,
  type TripPreferences,
} from "@/lib/planner/preferences";
import type { CorridorPlace } from "@/lib/poi/types";
import { GENERIC_PLACE_NAMES_BG } from "@/lib/i18n/locales/pick-place-generic";
import { timingRules } from "@/lib/planner/timing-rules";

const GENERIC = new Set([...GENERIC_PLACE_NAMES_BG, "fuel", "hotel"]);

export interface AnnotatedPlace extends CorridorPlace {
  alongKm: number;
  detourKm: number;
  priceAmount: number | null;
  /** National average used to colour this station. Null when the bulletin has no row. */
  nationalAvgPerL: number | null;
  priceBasis: "official" | "community" | null;
  priceSource: "e-control" | "tankerkoenig" | "nakordoni" | "fuelo" | "community" | null;
  observedAt: string | null;
  savingsEur: number | null;
  flagWeights?: Record<string, number>;
}

export function annotatePlaces(
  line: Array<[number, number]>,
  roadKm: number,
  places: CorridorPlace[]
): AnnotatedPlace[] {
  const geometryKm = Math.max(1, lineLengthKm(line));
  const scale = roadKm > 0 ? roadKm / geometryKm : 1;
  return places.map((place) => {
    const along = distanceToPolylineKm(line, {
      lng: place.lng,
      lat: place.lat,
    });
    return {
      ...place,
      alongKm:
        place.alongM == null
          ? along.alongKm * scale
          : (place.alongM / 1000) * scale,
      detourKm: place.distM == null ? along.distanceKm : place.distM / 1000,
      priceAmount: null,
      nationalAvgPerL: null,
      priceBasis: null,
      priceSource: null,
      observedAt: null,
      savingsEur: null,
    };
  });
}

/** Depots for lorries only (fuel-card networks); a car cannot always use them. */
const TRUCK_ONLY = /eurowag|truck\s*stop|truckstop|\blkw\b|tir\s*park/i;

export function isTruckOnlyStation(place: { name: string; brand?: string | null }): boolean {
  return TRUCK_ONLY.test(`${place.name} ${place.brand ?? ""}`);
}

export function isNamedPlace(place: { name: string }): boolean {
  const name = place.name.trim().toLocaleLowerCase("bg-BG");
  return name.length >= 2 && !GENERIC.has(name);
}

function isCandidate(
  place: AnnotatedPlace,
  options: { kinds: string[]; windowStartKm: number; windowEndKm: number; limit: number }
): boolean {
  if (!options.kinds.includes(place.kind)) return false;
  // Lorry-only depots suit a truck plan; a car cannot always use them.
  if (
    place.kind === "fuel" &&
    timingRules().kind !== "truck" &&
    isTruckOnlyStation(place)
  ) {
    return false;
  }
  return (
    place.alongKm >= options.windowStartKm - 8 &&
    place.alongKm <= options.windowEndKm + 8 &&
    place.detourKm <= options.limit
  );
}

export function pickPlace(
  places: AnnotatedPlace[],
  prefs: TripPreferences,
  options: {
    kinds: string[];
    windowStartKm: number;
    windowEndKm: number;
    looseDetourKm?: number;
    /**
     * Fuel only: what filling up at a station costs in euro, the way there and
     * back included, or null when its price is unknown. When given, the
     * cheapest priced station wins and unpriced ones come after.
     */
    costOf?: (place: AnnotatedPlace) => number | null;
  }
): AnnotatedPlace | null {
  const limit = options.looseDetourKm ?? detourLimitKm(prefs);
  const ranked = places
    .filter((place) => isCandidate(place, { ...options, limit }))
    .map((place) => ({ place, score: scorePlace(place, prefs) }));
  const fuelOnly =
    options.kinds.length > 0 && options.kinds.every((kind) => kind === "fuel");
  const costOf = fuelOnly ? options.costOf : undefined;
  ranked.sort((a, b) => {
    let cmp = 0;
    if (costOf) {
      const aCost = costOf(a.place);
      const bCost = costOf(b.place);
      if ((aCost == null) !== (bCost == null)) return aCost == null ? 1 : -1;
      // Cents decide; within a cent the handier station wins.
      if (aCost != null && bCost != null) cmp = Math.round((aCost - bCost) * 100);
    }
    if (cmp === 0) {
      cmp = fuelOnly
        ? compareFuelStops(a.place, a.score, b.place, b.score)
        : b.score - a.score;
    }
    if (cmp === 0) cmp = a.place.id.localeCompare(b.place.id);
    return cmp;
  });
  return ranked[0]?.place ?? null;
}

/** Both sides of a motorway services are one station to the driver. */
const SAME_STATION_KM = 1;

/**
 * How many stations with a known price `chosen` was the cheapest of, itself
 * included, among those the stop could have used. Null when another one asks
 * less per litre, or when there was nothing to compare with.
 */
export function cheapestOf(
  chosen: AnnotatedPlace,
  places: AnnotatedPlace[],
  prefs: TripPreferences,
  window: { windowStartKm: number; windowEndKm: number }
): number | null {
  const price = chosen.priceAmount;
  if (price == null) return null;
  const limit = detourLimitKm(prefs);
  const distinct: AnnotatedPlace[] = [];
  for (const place of [chosen, ...places]) {
    if (place.priceAmount == null) continue;
    if (!isCandidate(place, { kinds: ["fuel"], ...window, limit })) continue;
    if (place.priceAmount < price) return null;
    const twin = distinct.some(
      (other) =>
        other.id === place.id ||
        (other.name === place.name &&
          Math.abs(other.alongKm - place.alongKm) <= SAME_STATION_KM)
    );
    if (!twin) distinct.push(place);
  }
  return distinct.length >= 2 ? distinct.length : null;
}

export function pickSights(
  places: AnnotatedPlace[],
  prefs: TripPreferences,
  takenKm: number[],
  driveMin: number,
  distanceKm: number
): AnnotatedPlace[] {
  if (prefs.pace !== "scenic" || distanceKm <= 0) return [];
  const chosen: AnnotatedPlace[] = [];
  const ranked = places
    .filter(
      (place) => place.kind === "attraction" || place.kind === "viewpoint"
    )
    .filter((place) => isNamedPlace(place) && place.detourKm <= 8)
    .sort((a, b) => scorePlace(b, prefs) - scorePlace(a, prefs));
  for (const place of ranked) {
    const minute = (place.alongKm / distanceKm) * driveMin;
    if (minute < 20 || minute > driveMin - 20) continue;
    const crowded = [...takenKm, ...chosen.map((item) => item.alongKm)].some(
      (km) => Math.abs(km - place.alongKm) < 40
    );
    if (crowded) continue;
    chosen.push(place);
    if (chosen.length >= 2) break;
  }
  return chosen;
}

function scorePlace(place: AnnotatedPlace, prefs: TripPreferences): number {
  let score = placePreferenceScore(place, prefs);
  score += flagBias(place.flagWeights, prefs);
  if (isNamedPlace(place)) score += 6;
  if (place.priceAmount != null) score += 1;
  if (place.savingsEur != null) score += place.savingsEur * 4;
  score -= place.detourKm;
  return score;
}

/**
 * Euro to fill `liters` at a station `detourKm` off the road, counting the fuel
 * burnt driving there and back at the same price. Null without a price.
 */
export function fillCostEur(
  place: { priceAmount: number | null; detourKm: number },
  liters: number,
  consumptionPer100: number
): number | null {
  if (place.priceAmount == null || liters <= 0) return null;
  const detourLiters = (2 * Math.max(0, place.detourKm) * Math.max(0, consumptionPer100)) / 100;
  return place.priceAmount * (liters + detourLiters);
}

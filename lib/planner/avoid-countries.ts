/**
 * "Do not drive through these countries". The routing engines here have no
 * country filter, so the road is steered through border crossings that do not
 * touch an avoided country, and every road is checked against the country
 * outlines afterwards.
 */

import type { ProvidedRoadRoute } from "@/lib/api-clients/road-route";
import { BORDER_CROSSINGS } from "@/lib/constants/border-crossings";
import type { BorderCrossing } from "@/lib/constants/border-crossings";
import { getAllEuropeanCrossings } from "@/lib/constants/european-borders";
import { countriesAlongRoute } from "@/lib/geo/countries-along-route";
import { distanceToSegmentKm } from "@/lib/planner/line";
import type { GeoPoint } from "@/types/route.types";

/** How far off the straight line a steering crossing may sit. */
export const AVOID_MAX_LATERAL_KM = 320;
/** Single crossings tried first; pairs are built from the nearest of them. */
const MAX_SINGLES = 6;
const MAX_PAIR_BASE = 5;

export function pairSides(countryPair: string): string[] {
  return countryPair
    .split("-")
    .map((side) => side.trim().toUpperCase())
    .filter(Boolean);
}

/** The avoid list minus the trip's own ends (a trip into Serbia must enter it). */
export function effectiveAvoid(
  avoid: string[],
  originCountry: string | null,
  destinationCountry: string | null
): string[] {
  const ends = new Set([originCountry, destinationCountry].filter(Boolean));
  return [...new Set(avoid.map((code) => code.toUpperCase()))].filter(
    (code) => !ends.has(code)
  );
}

export function crossingTouches(countryPair: string, avoid: string[]): boolean {
  if (avoid.length === 0) return false;
  return pairSides(countryPair).some((side) => avoid.includes(side));
}

/** Avoided countries the road enters, in the order it enters them. */
export function avoidedOnRoute(
  route: Pick<ProvidedRoadRoute, "geometry"> | null | undefined,
  avoid: string[]
): string[] {
  if (!route || avoid.length === 0) return [];
  const coords = route.geometry?.coordinates as number[][] | undefined;
  if (!coords || coords.length < 2) return [];
  return countriesAlongRoute({ geometry: { coordinates: coords } }).filter(
    (code) => avoid.includes(code)
  );
}

export interface SteeringCrossing {
  id: string;
  coords: GeoPoint;
  lateralKm: number;
  t: number;
}

/** Crossings between the ends whose two sides are both allowed, nearest first. */
export function steeringCrossings(input: {
  origin: GeoPoint;
  destination: GeoPoint;
  avoid: string[];
  catalog?: BorderCrossing[];
}): SteeringCrossing[] {
  const catalog = input.catalog ?? [
    ...BORDER_CROSSINGS,
    ...getAllEuropeanCrossings(),
  ];
  const seen = new Set<string>();
  const rows: SteeringCrossing[] = [];
  for (const crossing of catalog) {
    if (seen.has(crossing.id)) continue;
    seen.add(crossing.id);
    if (crossingTouches(crossing.country_pair, input.avoid)) continue;
    const approach = distanceToSegmentKm(
      input.origin,
      input.destination,
      crossing.coords
    );
    if (approach.t < 0 || approach.t > 1) continue;
    if (approach.distanceKm > AVOID_MAX_LATERAL_KM) continue;
    rows.push({
      id: crossing.id,
      coords: crossing.coords,
      lateralKm: approach.distanceKm,
      t: approach.t,
    });
  }
  return rows.sort((a, b) => a.lateralKm - b.lateralKm);
}

/** Through-point sets to try: single crossings, then ordered pairs. */
export function steeringPlans(crossings: SteeringCrossing[]): SteeringCrossing[][] {
  const singles = crossings.slice(0, MAX_SINGLES).map((row) => [row]);
  const base = crossings.slice(0, MAX_PAIR_BASE);
  const pairs: SteeringCrossing[][] = [];
  for (let i = 0; i < base.length; i += 1) {
    for (let j = i + 1; j < base.length; j += 1) {
      const a = base[i]!;
      const b = base[j]!;
      pairs.push(a.t <= b.t ? [a, b] : [b, a]);
    }
  }
  return [...singles, ...pairs];
}

export interface AvoidResult {
  route: ProvidedRoadRoute;
  /** "clean": the given road already avoids them; "steered": a new road; "failed": no road found. */
  status: "clean" | "steered" | "failed";
  /** Avoided countries the returned road still enters (only when failed). */
  entered: string[];
}

/**
 * Returns a road that keeps out of `avoid`, or the given road with
 * status "failed" when none of the tried roads does.
 */
export async function routeAvoidingCountries(input: {
  direct: ProvidedRoadRoute;
  origin: GeoPoint;
  destination: GeoPoint;
  avoid: string[];
  /** Routes origin → (the trip's own via points and) these crossings → destination. */
  fetchThrough: (crossings: GeoPoint[]) => Promise<ProvidedRoadRoute | null>;
}): Promise<AvoidResult> {
  const entered = avoidedOnRoute(input.direct, input.avoid);
  if (entered.length === 0) {
    // Keep only alternatives that also stay out, so none is offered through them.
    return {
      route: {
        ...input.direct,
        alternatives: (input.direct.alternatives ?? []).filter(
          (alt) => avoidedOnRoute(alt, input.avoid).length === 0
        ),
      },
      status: "clean",
      entered: [],
    };
  }

  for (const alt of input.direct.alternatives ?? []) {
    if (avoidedOnRoute(alt, input.avoid).length === 0) {
      return {
        route: {
          provider: input.direct.provider,
          distance_km: alt.distance_km,
          duration_min: alt.duration_min,
          geometry: alt.geometry,
          maneuvers: alt.maneuvers,
          alternatives: [],
        },
        status: "steered",
        entered: [],
      };
    }
  }

  const plans = steeringPlans(
    steeringCrossings({
      origin: input.origin,
      destination: input.destination,
      avoid: input.avoid,
    })
  );
  const singles = plans.filter((plan) => plan.length === 1);
  const pairs = plans.filter((plan) => plan.length > 1);

  const tryPlans = async (batch: SteeringCrossing[][]) => {
    const routed = await Promise.all(
      batch.map((plan) =>
        input.fetchThrough(plan.map((row) => row.coords))
      )
    );
    return routed
      .filter((route): route is ProvidedRoadRoute => Boolean(route))
      .filter((route) => avoidedOnRoute(route, input.avoid).length === 0)
      .sort((a, b) => a.duration_min - b.duration_min)[0];
  };

  const best = (await tryPlans(singles)) ?? (await tryPlans(pairs));
  if (best) return { route: best, status: "steered", entered: [] };
  return { route: input.direct, status: "failed", entered };
}

/**
 * OSRM routing client — real road distances, geometry, and step list.
 * Default: public demo server (no API key).
 * Production can set OSRM_API_URL. fetchDrivingRoute tries Valhalla first
 * when OCI_GEO_BASE_URL and OCI_GEO_API_KEY are both set.
 */

import type { RoadRoute } from "@/lib/api-clients/road-route";
import { stepsToManeuvers } from "@/lib/utils/maneuvers";

export type OsrmRouteResult = RoadRoute;

interface OsrmStep {
  name?: string;
  distance?: number;
  duration?: number;
  maneuver?: {
    type?: string;
    modifier?: string;
    location?: [number, number];
    exit?: number;
  };
}

interface OsrmResponse {
  code: string;
  routes?: Array<{
    distance: number;
    duration: number;
    weight?: number;
    geometry: GeoJSON.LineString;
    legs?: Array<{ steps?: OsrmStep[] }>;
  }>;
}

const DEFAULT_OSRM_URL = "https://router.project-osrm.org";
const REQUEST_TIMEOUT_MS = 15_000;

function getOsrmBaseUrl(): string {
  return (process.env.OSRM_API_URL ?? DEFAULT_OSRM_URL).replace(/\/$/, "");
}

function flattenSteps(
  legs: Array<{ steps?: OsrmStep[] }> | undefined
): OsrmStep[] {
  return (legs ?? []).flatMap((leg) => leg.steps ?? []);
}

export function buildOsrmCoordinateString(
  coords: Array<{ lng: number; lat: number }>
): string {
  return coords.map((c) => `${c.lng},${c.lat}`).join(";");
}

/** OSRM `bearings`: one entry per point, empty where the direction is free. */
export function buildOsrmBearings(
  coords: Array<{ lng: number; lat: number; heading?: number }>
): string | null {
  if (coords.every((point) => point.heading == null)) return null;
  return coords
    .map((point) => (point.heading == null ? "" : `${Math.round(point.heading) % 360},60`))
    .join(";");
}

export async function fetchOsrmRoute(
  coords: Array<{ lng: number; lat: number; heading?: number }>,
  options?: { alternatives?: boolean }
): Promise<OsrmRouteResult | null> {
  if (coords.length < 2) return null;
  const bearings = buildOsrmBearings(coords);
  if (bearings) {
    const directed = await requestOsrm(coords, options, bearings);
    // No road in that direction nearby: any road is better than none.
    if (directed) return directed;
  }
  return requestOsrm(coords, options, null);
}

async function requestOsrm(
  coords: Array<{ lng: number; lat: number }>,
  options: { alternatives?: boolean } | undefined,
  bearings: string | null
): Promise<OsrmRouteResult | null> {
  const coordinateString = buildOsrmCoordinateString(coords);
  const wantAlts = options?.alternatives ?? true;
  const url =
    `${getOsrmBaseUrl()}/route/v1/driving/${coordinateString}` +
    `?overview=full&geometries=geojson&steps=true` +
    (wantAlts ? "&alternatives=true" : "") +
    (bearings ? `&bearings=${encodeURIComponent(bearings)}` : "");

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
      next: { revalidate: 0 },
    });

    if (!response.ok) return null;

    const data = (await response.json()) as OsrmResponse;
    const routes = data.routes ?? [];
    const primary = routes[0];
    if (data.code !== "Ok" || !primary) return null;

    const alternatives = routes.slice(1, 4).map((route, index) => ({
      distance_km: Math.round(route.distance / 1000),
      duration_min: Math.round(route.duration / 60),
      geometry: route.geometry,
      weight: route.weight ?? index + 1,
      maneuvers: stepsToManeuvers(flattenSteps(route.legs)),
    }));

    return {
      distance_km: Math.round(primary.distance / 1000),
      duration_min: Math.round(primary.duration / 60),
      geometry: primary.geometry,
      maneuvers: stepsToManeuvers(flattenSteps(primary.legs)),
      alternatives,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

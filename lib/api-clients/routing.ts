/**
 * Driving routes: Valhalla when OCI geo is configured, otherwise OSRM.
 * A timeout, network error, 401, 5xx, or unusable Valhalla body uses OSRM.
 */

import {
  logGeo,
  ociGeoEnvState,
  readOciGeoConfig,
  shouldFallback,
} from "@/lib/api-clients/oci-geo";
import { fetchOsrmRoute } from "@/lib/api-clients/osrm";
import type { ProvidedRoadRoute } from "@/lib/api-clients/road-route";
import {
  fetchValhallaRoute,
  type ValhallaCosting,
} from "@/lib/api-clients/valhalla";
import type { Locale } from "@/lib/i18n/locale";
import { TRUCK_SPEED_KMH } from "@/lib/planner/truck";

export async function fetchDrivingRoute(
  coords: Array<{ lng: number; lat: number; heading?: number }>,
  costing?: ValhallaCosting,
  locale: Locale = "bg"
): Promise<ProvidedRoadRoute | null> {
  const state = ociGeoEnvState();
  if (state === "ready") {
    const config = readOciGeoConfig();
    if (config) {
      const valhalla = await fetchValhallaRoute(coords, config, costing, locale);
      if (valhalla.ok) {
        logGeo("routing", { provider: "valhalla", outcome: "ok" });
        return { provider: "valhalla", ...valhalla.route };
      }
      if (!shouldFallback(valhalla.outcome)) {
        logGeo("routing", {
          provider: "valhalla",
          outcome: valhalla.outcome,
          fallback: "none",
        });
        return null;
      }
      logGeo("routing", {
        provider: "valhalla",
        outcome: valhalla.outcome,
        fallback: "osrm",
      });
    }
  } else if (state === "incomplete") {
    logGeo("routing", {
      provider: "valhalla",
      outcome: "skipped",
      reason: "incomplete_env",
      fallback: "osrm",
    });
  }

  const osrm = await fetchOsrmRoute(coords);
  if (!osrm) {
    logGeo("routing", { provider: "osrm", outcome: "empty" });
    return null;
  }
  logGeo("routing", { provider: "osrm", outcome: "ok" });
  // OSRM knows only cars: a truck gets the same road (its limits unchecked;
  // the planner warns) at lorry speeds.
  if (costing?.truck) return { provider: "osrm", ...slowToTruck(osrm) };
  return { provider: "osrm", ...osrm };
}

/** A car road's times at about 80 km/h, never faster than the car. */
function slowToTruck<T extends { distance_km: number; duration_min: number; alternatives?: Array<{ distance_km: number; duration_min: number }> }>(
  route: T
): T {
  const slow = (distanceKm: number, durationMin: number) =>
    Math.round(Math.max(durationMin * 1.1, (distanceKm / TRUCK_SPEED_KMH) * 60));
  return {
    ...route,
    duration_min: slow(route.distance_km, route.duration_min),
    ...(route.alternatives
      ? {
          alternatives: route.alternatives.map((alt) => ({
            ...alt,
            duration_min: slow(alt.distance_km, alt.duration_min),
          })),
        }
      : {}),
  };
}

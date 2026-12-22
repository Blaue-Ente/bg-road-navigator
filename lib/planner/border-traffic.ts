import type { GeoPoint } from "@/types/route.types";
import { getTomTomIncidents } from "@/lib/api-clients/tomtom";

const PAD_DEG = 0.12;

/**
 * Highest TomTom incident delay inside a small box around a crossing.
 * Határinfó supplies the queue for Serbia–Hungary. This delay stays beside it.
 * AMSS is not fetched. The incidents come through the shared one-degree tiles,
 * so a plan costs at most one counted call a tile and nothing once the month's
 * free calls are used up.
 */
export async function trafficDelayNearBorder(input: {
  coords: GeoPoint;
  apiKey?: string | null;
  fetchImpl?: typeof fetch;
}): Promise<number | null> {
  const apiKey = input.apiKey?.trim();
  if (!apiKey) return null;
  const { lng, lat } = input.coords;
  const incidents = await getTomTomIncidents(
    { w: lng, s: lat, e: lng, n: lat },
    { key: apiKey, fetchImpl: input.fetchImpl }
  );
  return maxTrafficDelayMin(
    incidents.filter(
      ({ coords }) => Math.abs(coords.lng - lng) <= PAD_DEG && Math.abs(coords.lat - lat) <= PAD_DEG
    )
  );
}

export function maxTrafficDelayMin(incidents: Array<{ delayMin?: number | null }>): number | null {
  const best = Math.max(0, ...incidents.map((incident) => incident.delayMin ?? 0));
  return best > 0 ? Math.round(best) : null;
}

import type { TrafficIncident } from "@/lib/api-clients/tomtom";
import { haversineKm } from "@/lib/geo/haversine";
import { hazardsFor } from "@/lib/hazards/along-route";
import { loadDatexSnapshot } from "@/lib/hazards/datex";
import type { RoadHazard, RoadHazardKind } from "@/lib/hazards/types";
import type { Bbox } from "@/lib/traffic/tiles";

/** Rough frame of Bulgaria: outside it the Road Infrastructure Agency has nothing. */
const BULGARIA: Bbox = { w: 22.3, s: 41.2, e: 28.7, n: 44.3 };

/** The first read after a quiet time is one big file; the map does not wait for that. */
export const OFFICIAL_WAIT_MS = 2_500;

export type OfficialIncident = TrafficIncident & { official: RoadHazard };

const TYPE: Record<RoadHazardKind, TrafficIncident["type"]> = {
  closed: "road_closure",
  roadworks: "construction",
  danger: "hazard",
  conditions: "weather",
};

const SEVERITY: Record<RoadHazardKind, TrafficIncident["severity"]> = {
  closed: "critical",
  danger: "major",
  conditions: "major",
  roadworks: "moderate",
};

const overlaps = (a: Bbox, b: Bbox) => a.w <= b.e && a.e >= b.w && a.s <= b.n && a.n >= b.s;

/** Notices of the agency inside the view, as map incidents. Expired ones are left out. */
export function officialIncidents(
  hazards: RoadHazard[],
  bbox: Bbox,
  now = Date.now()
): OfficialIncident[] {
  // The map does not know the vehicle, so it leaves out what is only for lorries.
  return hazardsFor(hazards, { from: now, to: now, weightT: null })
    .filter(
      (hazard) =>
        hazard.lng >= bbox.w && hazard.lng <= bbox.e && hazard.lat >= bbox.s && hazard.lat <= bbox.n
    )
    .map((row) => {
      const hazard = { ...row };
      delete hazard.line;
      return hazard;
    })
    .map((hazard) => ({
      id: `api-bg-${hazard.id}`,
      type: TYPE[hazard.kind],
      title: hazard.road_km_bg ?? "",
      description: hazard.text_bg,
      coords: { lng: hazard.lng, lat: hazard.lat },
      severity: SEVERITY[hazard.kind],
      delayMin: 0,
      publishedAt: "",
      updatedAt: "",
      official: hazard,
    }));
}

/** Official notices first; a commercial report of the same thing in the same place is dropped. */
export function withOfficial(
  official: OfficialIncident[],
  others: TrafficIncident[],
  nearKm = 0.25
): TrafficIncident[] {
  return [
    ...official,
    ...others.filter(
      (other) =>
        !official.some(
          (notice) =>
            notice.type === other.type && haversineKm(notice.coords, other.coords) <= nearKm
        )
    ),
  ];
}

/**
 * Official Bulgarian notices for a view. A slow first read goes on after the
 * answer (`later`) and fills the shared 15-minute copy for the next request.
 */
export async function loadOfficialIncidents(
  bbox: Bbox,
  later: (task: () => Promise<unknown>) => void,
  waitMs = OFFICIAL_WAIT_MS
): Promise<OfficialIncident[]> {
  if (!overlaps(bbox, BULGARIA)) return [];
  const loading = loadDatexSnapshot().catch(() => null);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const snapshot = await Promise.race([
    loading,
    new Promise<"slow">((resolve) => {
      timer = setTimeout(() => resolve("slow"), waitMs);
    }),
  ]);
  clearTimeout(timer);
  if (snapshot === "slow") {
    later(() => loading);
    return [];
  }
  return officialIncidents(snapshot?.situations ?? [], bbox);
}

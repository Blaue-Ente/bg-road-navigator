import file from "@/lib/hotspots/data/hotspots.json";
import type { Hotspot, HotspotFile } from "@/lib/hotspots/types";

const data = file as HotspotFile;

export function loadHotspotFile(): HotspotFile {
  return data;
}

export function loadHotspots(): Hotspot[] {
  return data.hotspots;
}

export function hotspotsInBbox(
  hotspots: Hotspot[],
  bbox: { west: number; south: number; east: number; north: number },
  limit = 1500
): { hotspots: Hotspot[]; truncated: boolean } {
  const matched = hotspots.filter(
    (hotspot) =>
      hotspot.lng >= bbox.west &&
      hotspot.lng <= bbox.east &&
      hotspot.lat >= bbox.south &&
      hotspot.lat <= bbox.north
  );
  if (matched.length <= limit) return { hotspots: matched, truncated: false };
  // A wide view keeps the worst places, not the first ones in the file
  // (which would show one country and leave its neighbour empty).
  const worst = [...matched]
    .sort((a, b) => b.severity - a.severity)
    .slice(0, limit);
  return { hotspots: worst, truncated: true };
}

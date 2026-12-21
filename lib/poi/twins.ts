import { haversineKm } from "@/lib/geo/haversine";
import type { PoiItem } from "@/lib/poi/types";

/**
 * Two fuel entries of one brand this close are one station drawn twice (a
 * point and an outline). Opposite sides of a motorway are further apart.
 */
const SAME_STATION_KM = 0.04;

/**
 * The places service lists a building outline twice: as a way or relation and
 * as the area made from it, whose number is 2n for way n and 2n+1 for relation n.
 */
export function osmObjectId(id: string): string {
  const match = /^a(\d+)$/.exec(id);
  if (!match) return id;
  const area = Number(match[1]);
  return area % 2 === 0 ? `w${area / 2}` : `r${(area - 1) / 2}`;
}

function brandKey(item: PoiItem): string {
  return (item.brand ?? item.name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

function samePlace(a: PoiItem, b: PoiItem): boolean {
  if (a.type !== b.type) return false;
  if (osmObjectId(a.id) === osmObjectId(b.id)) return true;
  return (
    a.type === "fuel" &&
    brandKey(a) === brandKey(b) &&
    haversineKm({ lng: a.lon, lat: a.lat }, { lng: b.lon, lat: b.lat }) <= SAME_STATION_KM
  );
}

/** One entry per place, in the given order, with the tags of its twins added. */
export function mergeTwins(items: PoiItem[]): PoiItem[] {
  const out: PoiItem[] = [];
  for (const item of items) {
    const at = out.findIndex((kept) => samePlace(kept, item));
    if (at < 0) {
      out.push(item);
      continue;
    }
    const kept = out[at]!;
    // The area is the copy; the object itself keeps its number.
    const main = kept.id.startsWith("a") && !item.id.startsWith("a") ? item : kept;
    const twin = main === kept ? item : kept;
    out[at] = {
      ...main,
      brand: main.brand ?? twin.brand,
      operator: main.operator ?? twin.operator,
      tags: { ...twin.tags, ...main.tags },
    };
  }
  return out;
}

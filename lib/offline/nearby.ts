import { getPlaces, listPacks } from "@/lib/offline/db";
import { PlaceIndex, type PlaceRow } from "@/lib/offline/places";
import { project, TILE_MAX_ZOOM } from "@/lib/offline/tiles";

/** The places of every package that covers a point; null when none does. */
export async function placesAround(at: { lng: number; lat: number }): Promise<PlaceIndex | null> {
  const [x, y] = project(at.lng, at.lat, TILE_MAX_ZOOM).map(Math.floor);
  const key = `${TILE_MAX_ZOOM}/${x}/${y}`;
  const packs = (await listPacks()).filter((pack) => pack.state === "ready" && pack.tiles.includes(key));
  if (!packs.length) return null;
  const rows: PlaceRow[] = [];
  // A town and a trip through it hold many of the same places.
  const seen = new Set<string>();
  for (const pack of packs) {
    for (const row of await getPlaces(pack.id)) {
      const id = `${row[0]}|${row[1]}|${row[3]}|${row[4]}`;
      if (packs.length > 1) {
        if (seen.has(id)) continue;
        seen.add(id);
      }
      rows.push(row);
    }
  }
  return new PlaceIndex(rows);
}

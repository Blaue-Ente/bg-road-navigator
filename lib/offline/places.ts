import type { VectorTile, VectorTileFeature } from "@mapbox/vector-tile";
import { foldStreetName } from "@/lib/geo/street-match";
import { haversineKm } from "@/lib/geo/haversine";
import { unproject } from "@/lib/offline/tiles";

/** Kinds of places a driver can look for without a connection. */
export const PLACE_KINDS = [
  "fuel",
  "charge",
  "food",
  "hotel",
  "parking",
  "shop",
  "pharmacy",
  "hospital",
  "bank",
  "sight",
  "police",
  "wc",
  "transit",
  "other",
  "town",
  "street",
] as const;
export type PlaceKind = (typeof PLACE_KINDS)[number];

/** The kinds kept along the road; around the destination every kind is. */
const ROADSIDE = new Set<PlaceKind>([
  "fuel",
  "charge",
  "food",
  "hotel",
  "parking",
  "shop",
  "pharmacy",
  "hospital",
  "bank",
  "police",
  "wc",
]);

/** Kinds worth a row even when the map has no name for them. */
const NAMELESS = new Set<PlaceKind>(["fuel", "charge", "parking", "pharmacy", "hospital", "bank", "police", "wc"]);

const BY_CLASS: Record<string, PlaceKind> = {
  fuel: "fuel",
  charging_station: "charge",
  restaurant: "food",
  fast_food: "food",
  cafe: "food",
  lodging: "hotel",
  campsite: "hotel",
  parking: "parking",
  grocery: "shop",
  bakery: "shop",
  pharmacy: "pharmacy",
  hospital: "hospital",
  bank: "bank",
  atm: "bank",
  attraction: "sight",
  museum: "sight",
  castle: "sight",
  monument: "sight",
  art_gallery: "sight",
  zoo: "sight",
  beach: "sight",
  police: "police",
  toilets: "wc",
  bus_station: "transit",
  railway: "transit",
  ferry_terminal: "transit",
  aerodrome: "transit",
  airport: "transit",
  harbor: "transit",
  town_hall: "other",
  college: "other",
  place_of_worship: "other",
  stadium: "other",
  embassy: "other",
  theatre: "other",
};

/** [kind, name, name in Bulgarian or "", lng, lat] */
export type PlaceRow = [kind: number, name: string, bg: string, lng: number, lat: number];

function kindOf(properties: Record<string, unknown>): PlaceKind | null {
  const cls = String(properties.class ?? "");
  const sub = String(properties.subclass ?? "");
  return BY_CLASS[sub] ?? BY_CLASS[cls] ?? null;
}

const round5 = (value: number) => Math.round(value * 1e5) / 1e5;

function pointOf(
  feature: VectorTileFeature,
  extent: number,
  tile: { x: number; y: number }
): [number, number] | null {
  // The middle of the longest line, or the point itself.
  const line = feature.loadGeometry().sort((a, b) => b.length - a.length)[0];
  const point = line?.[Math.floor(line.length / 2)];
  if (!point || point.x < 0 || point.y < 0 || point.x > extent || point.y > extent) return null;
  const [lng, lat] = unproject(tile.x + point.x / extent, tile.y + point.y / extent, 14);
  return [round5(lng), round5(lat)];
}

/**
 * The places of one detailed tile. `all` is for tiles around the destination
 * and the stops: streets and every kind of place; along the road only what
 * helps on the way.
 */
export function placesOfTile(
  tile: VectorTile,
  at: { x: number; y: number },
  all: boolean
): PlaceRow[] {
  const rows: PlaceRow[] = [];
  const seen = new Set<string>();
  const add = (kind: PlaceKind, feature: VectorTileFeature, extent: number, name: string) => {
    const point = pointOf(feature, extent, at);
    if (!point) return;
    const bg = String(feature.properties["name:bg"] ?? "");
    rows.push([PLACE_KINDS.indexOf(kind), name, bg === name ? "" : bg, point[0], point[1]]);
  };
  const poi = tile.layers.poi;
  for (let i = 0; poi && i < poi.length; i++) {
    const feature = poi.feature(i);
    const kind = kindOf(feature.properties);
    if (!kind || (!all && !ROADSIDE.has(kind))) continue;
    const name = String(feature.properties.name ?? "");
    if (!name && !NAMELESS.has(kind)) continue;
    add(kind, feature, poi.extent, name);
  }
  const place = tile.layers.place;
  for (let i = 0; place && i < place.length; i++) {
    const feature = place.feature(i);
    const name = String(feature.properties.name ?? "");
    if (name) add("town", feature, place.extent, name);
  }
  const streets = all ? tile.layers.transportation_name : undefined;
  for (let i = 0; streets && i < streets.length; i++) {
    const feature = streets.feature(i);
    const name = String(feature.properties.name ?? "");
    if (!name || seen.has(name)) continue;
    seen.add(name);
    add("street", feature, streets.extent, name);
  }
  return rows;
}

export interface OfflinePlace {
  id: string;
  kind: PlaceKind;
  /** Empty when the map has no name for it. */
  name: string;
  lng: number;
  lat: number;
  /** Straight line from `near`. */
  km: number | null;
}

/** Turkish dotless i has no accent to strip, so it needs its own step. */
export function foldName(value: string): string {
  return foldStreetName(value.replace(/ı/g, "i").replace(/İ/g, "I"));
}

/** A house number at the end of what was typed ("Atatürk Caddesi 12"). */
export function houseNumberOf(query: string): string | null {
  return /\s(\d+\s?[\p{L}]?)$/u.exec(query.trim())?.[1]?.replace(/\s/g, "").toUpperCase() ?? null;
}

const toPlace = (row: PlaceRow, near: { lng: number; lat: number } | null): OfflinePlace => ({
  id: `${row[3]},${row[4]},${row[0]}`,
  kind: PLACE_KINDS[row[0]] ?? "other",
  name: row[1],
  lng: row[3],
  lat: row[4],
  km: near ? haversineKm(near, { lng: row[3], lat: row[4] }) : null,
});

export class PlaceIndex {
  private readonly folded: string[];

  constructor(private readonly rows: readonly PlaceRow[]) {
    this.folded = rows.map((row) => (row[2] ? `${foldName(row[1])}|${foldName(row[2])}` : foldName(row[1])));
  }

  /** Nearest places of one kind. */
  nearest(kind: PlaceKind, near: { lng: number; lat: number }, limit = 20): OfflinePlace[] {
    const wanted = PLACE_KINDS.indexOf(kind);
    return this.rows
      .filter((row) => row[0] === wanted)
      .map((row) => toPlace(row, near))
      .sort((a, b) => a.km! - b.km!)
      .slice(0, limit);
  }

  /** Places whose name has the words typed, best match first, then nearest. */
  search(query: string, near: { lng: number; lat: number } | null, limit = 12): OfflinePlace[] {
    const wanted = foldName(query);
    if (wanted.length < 2) return [];
    const words = wanted.split(" ");
    // "Talatpasa" and "Talat Pasa" are the same street to the one who types.
    const joined = wanted.replace(/ /g, "");
    const hits: Array<{ place: OfflinePlace; score: number }> = [];
    this.folded.forEach((names, i) => {
      if (
        !words.every((word) => names.includes(word)) &&
        !(joined.length >= 5 && names.replace(/ /g, "").includes(joined))
      ) {
        return;
      }
      const place = toPlace(this.rows[i], near);
      const best = Math.min(
        ...names.split("|").map((name) =>
          name === wanted || name.replace(/ /g, "") === joined ? 0 : name.startsWith(wanted) ? 1 : ` ${name}`.includes(` ${wanted}`) ? 2 : 3
        )
      );
      hits.push({ place, score: best * 10 + (place.kind === "town" ? 0 : 2) });
    });
    hits.sort((a, b) => a.score - b.score || (a.place.km ?? 0) - (b.place.km ?? 0));
    const out: OfflinePlace[] = [];
    for (const { place } of hits) {
      // One street is cut into a piece per tile, and big places repeat.
      const twin = out.some(
        (other) => other.name === place.name && other.kind === place.kind && haversineKm(other, place) < 3
      );
      if (!twin) out.push(place);
      if (out.length >= limit) break;
    }
    return out;
  }

  /** Every piece of a street, for finding a house number on it. */
  piecesOf(street: OfflinePlace): OfflinePlace[] {
    const kind = PLACE_KINDS.indexOf("street");
    return this.rows
      .filter((row) => row[0] === kind && row[1] === street.name)
      .map((row) => toPlace(row, street))
      .filter((piece) => piece.km! < 6);
  }
}

/** The house with this number standing on this street, in one tile. */
export function houseInTile(
  tile: VectorTile,
  at: { x: number; y: number },
  street: string,
  number: string
): { lng: number; lat: number; offM: number } | null {
  const houses = tile.layers.housenumber;
  const names = tile.layers.transportation_name;
  if (!houses || !names) return null;
  const lines: Array<Array<[number, number]>> = [];
  for (let i = 0; i < names.length; i++) {
    const feature = names.feature(i);
    if (feature.properties.name !== street) continue;
    for (const line of feature.loadGeometry()) {
      lines.push(line.map((p) => [p.x / names.extent, p.y / names.extent]));
    }
  }
  if (!lines.length) return null;
  const lat0 = unproject(0, at.y + 0.5, 14)[1];
  const tileM = (40_075_017 * Math.cos((lat0 * Math.PI) / 180)) / 2 ** 14;
  let best: { lng: number; lat: number; offM: number } | null = null;
  for (let i = 0; i < houses.length; i++) {
    const feature = houses.feature(i);
    if (String(feature.properties.housenumber ?? "").toUpperCase() !== number) continue;
    const p = feature.loadGeometry()[0]?.[0];
    if (!p) continue;
    const x = p.x / houses.extent;
    const y = p.y / houses.extent;
    let off = Infinity;
    for (const line of lines) {
      for (let k = 1; k < line.length; k++) {
        const [a, b] = [line[k - 1], line[k]];
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        off = Math.min(off, Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y));
      }
    }
    const offM = off * tileM;
    if (offM > 60 || (best && offM >= best.offM)) continue;
    const [lng, lat] = unproject(at.x + x, at.y + y, 14);
    best = { lng: round5(lng), lat: round5(lat), offM };
  }
  return best;
}

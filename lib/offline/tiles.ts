/** Slippy-map tile arithmetic for the offline package. */

export const TILE_MAX_ZOOM = 14;
/** Coordinates inside a vector tile run from 0 to this. */
export const TILE_EXTENT = 4096;

export type LngLat = readonly [lng: number, lat: number];

export interface TileId {
  z: number;
  x: number;
  y: number;
}

export function tileKey(tile: TileId): string {
  return `${tile.z}/${tile.x}/${tile.y}`;
}

/** Position in tiles (with fractions) at a zoom. */
export function project(lng: number, lat: number, z: number): [number, number] {
  const n = 2 ** z;
  const sin = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return [
    ((lng + 180) / 360) * n,
    (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * n,
  ];
}

export function unproject(x: number, y: number, z: number): [number, number] {
  const n = 2 ** z;
  const lat = (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n))) * 180) / Math.PI;
  return [(x / n) * 360 - 180, lat];
}

export interface PackArea {
  /** The planned road. */
  line: readonly LngLat[];
  /** Main roads out of a town, kept in a narrower strip. */
  roads?: ReadonlyArray<readonly LngLat[]>;
  /** Places kept with more around them: the destination, stops, nights. */
  around: ReadonlyArray<{ lng: number; lat: number; km: number }>;
}

/** Kilometres kept on each side of the road, at the most detailed zoom. */
export const CORRIDOR_KM = 2.5;
/** The same along the main roads of a town package. */
export const ROAD_CORRIDOR_KM = 1;

function addCircle(out: Set<string>, z: number, lng: number, lat: number, km: number) {
  const [cx, cy] = project(lng, lat, z);
  const tileKm = (40075 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
  const r = km / tileKm;
  const last = 2 ** z - 1;
  for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(last, Math.floor(cx + r)); x++) {
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(last, Math.floor(cy + r)); y++) {
      // Nearest point of the tile to the centre.
      const dx = Math.max(x - cx, 0, cx - x - 1);
      const dy = Math.max(y - cy, 0, cy - y - 1);
      if (dx * dx + dy * dy <= r * r) out.add(`${z}/${x}/${y}`);
    }
  }
}

function addLine(out: Set<string>, z: number, line: readonly LngLat[], km: number) {
  const step = Math.max(0.4, km / 3);
  let last: LngLat | null = null;
  for (const point of line) {
    if (last) {
      const dLat = (point[1] - last[1]) * 111.2;
      const dLng = (point[0] - last[0]) * 111.2 * Math.cos((point[1] * Math.PI) / 180);
      const gap = Math.hypot(dLat, dLng);
      if (gap < step) continue;
      const parts = Math.floor(gap / step);
      for (let i = 1; i < parts; i++) {
        const t = i / parts;
        addCircle(out, z, last[0] + (point[0] - last[0]) * t, last[1] + (point[1] - last[1]) * t, km);
      }
    }
    addCircle(out, z, point[0], point[1], km);
    last = point;
  }
  const end = line.at(-1);
  if (end) addCircle(out, z, end[0], end[1], km);
}

/**
 * Every tile the package needs, from the whole of Europe down to street level,
 * coarse zooms first. The road gets a strip, the given places a circle.
 */
export function packTiles(area: PackArea, maxZoom = TILE_MAX_ZOOM): string[] {
  const out = new Set<string>();
  const lines = [
    { line: area.line, km: CORRIDOR_KM },
    ...(area.roads ?? []).map((line) => ({ line, km: ROAD_CORRIDOR_KM })),
  ];
  for (let z = 0; z <= maxZoom; z++) {
    const tileKm = (40075 * 0.72) / 2 ** z;
    // In the middle zooms a wider strip avoids blank edges; the far ones are
    // heavy (half a megabyte each) and one tile already fills the screen.
    const width = (km: number) => (z >= 13 || z <= 5 ? km : Math.max(km, tileKm * 0.5));
    for (const { line, km } of lines) addLine(out, z, line, width(km));
    const km = width(CORRIDOR_KM);
    for (const place of area.around) addCircle(out, z, place.lng, place.lat, Math.max(place.km, z < 13 ? km : 0));
  }
  return [...out];
}

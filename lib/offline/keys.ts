/** Addresses of the map, on the network and in an offline package. */
export const HOST = "https://tiles.openfreemap.org/";
export const PROTOCOL = "poff";
export const PREFIX = `${PROTOCOL}://tiles.openfreemap.org/`;

/** The version in the middle changes every week; a kept tile is good all the same. */
const TILE = /^planet\/[^/]+\/(\d+)\/(\d+)\/(\d+)\.pbf$/;

/** The key a map address is stored under: `14/x/y` for a tile, else its path. */
export function offlineKey(url: string): { tile: string } | { asset: string } | null {
  const path = url.startsWith(HOST) ? url.slice(HOST.length) : url.startsWith(PREFIX) ? url.slice(PREFIX.length) : null;
  if (path == null) return null;
  const tile = TILE.exec(path);
  return tile ? { tile: `${tile[1]}/${tile[2]}/${tile[3]}` } : { asset: decodeURIComponent(path) };
}

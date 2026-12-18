/**
 * Traffic-flow tiles go through our own route (`/api/traffic/flow/z/x/y`) so
 * the TomTom key stays on the server and every driver looking at the same
 * place shares one copy for a minute or two at the CDN. TomTom updates flow
 * once a minute, so nobody sees older traffic than before.
 */

/** No flow tiles under this zoom: the whole country on screen, roads too thin to read. */
export const FLOW_MIN_ZOOM = 7;
export const FLOW_MAX_ZOOM = 18;

/** TomTom's raster tiles allow 200,000 calls a day; stop at 80 % of that. */
export const FLOW_DAILY_LIMIT_DEFAULT = 160_000;

/** CDN share time bounds in seconds; TomTom's own max-age wins inside them. */
export const FLOW_CDN_MIN_S = 30;
export const FLOW_CDN_MAX_S = 120;
export const FLOW_CDN_DEFAULT_S = 60;

export type FlowEnv = Record<string, string | undefined>;

function clean(value: string | undefined): string | null {
  const v = value?.trim();
  return v ? v : null;
}

/**
 * The key the server sends to TomTom. A server-only `TOMTOM_TILES_KEY` is
 * preferred; the older browser key (domain whitelist) still works because the
 * server names our own site as the referrer.
 */
export function flowServerKey(env: FlowEnv = process.env): {
  key: string;
  needsReferer: boolean;
} | null {
  const server = clean(env.TOMTOM_TILES_KEY);
  if (server) return { key: server, needsReferer: false };
  const browser = clean(env.NEXT_PUBLIC_TOMTOM_TILES_KEY) ?? clean(env.NEXT_TOMTOM_TILES_KEY);
  if (browser) return { key: browser, needsReferer: true };
  return null;
}

/** Daily cap for calls to TomTom (all servers together). */
export function flowDailyLimit(env: FlowEnv = process.env): number {
  const raw = Number(env.TOMTOM_FLOW_DAILY_LIMIT);
  return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : FLOW_DAILY_LIMIT_DEFAULT;
}

export interface TileCoords {
  z: number;
  x: number;
  y: number;
}

/** Valid tile numbers only (z inside the layer's range, x and y on the grid). */
export function parseTile(z: string, x: string, y: string): TileCoords | null {
  const ints = [z, x, y.replace(/\.png$/, "")].map((part) =>
    /^\d{1,7}$/.test(part) ? Number(part) : NaN
  );
  if (ints.some((n) => !Number.isInteger(n))) return null;
  const [zn, xn, yn] = ints;
  if (zn < FLOW_MIN_ZOOM || zn > FLOW_MAX_ZOOM) return null;
  const size = 2 ** zn;
  if (xn >= size || yn >= size) return null;
  return { z: zn, x: xn, y: yn };
}

/**
 * TomTom flow tile URL. The style "relative0" cannot be combined with
 * `thickness` (TomTom answers 400), so only `tileSize` is sent. 512 px tiles
 * cover four times the area of 256 px ones: fewer calls.
 */
export function tomtomFlowUrl(tile: TileCoords, key: string): string {
  return `https://api.tomtom.com/traffic/map/4/tile/flow/relative0/${tile.z}/${tile.x}/${tile.y}.png?key=${encodeURIComponent(key)}&tileSize=512`;
}

/** How long the CDN shares a tile: TomTom's max-age, kept between 30 and 120 s. */
export function cdnSeconds(tomtomCacheControl: string | null): number {
  const match = tomtomCacheControl?.match(/max-age=(\d+)/i);
  const seconds = match ? Number(match[1]) : FLOW_CDN_DEFAULT_S;
  return Math.min(FLOW_CDN_MAX_S, Math.max(FLOW_CDN_MIN_S, seconds));
}

/** A 1x1 transparent PNG: what the layer shows when the day's calls are used up. */
export const EMPTY_PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII="
  ),
  (c) => c.charCodeAt(0)
);

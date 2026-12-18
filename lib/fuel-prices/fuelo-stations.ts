/**
 * Fuelo Pro: the current price of one station (`/v2/gasstations/{id}/prices`).
 * A station is first found with `/v2/gasstations/nearby` around the point we
 * already know from the map, then its prices are read.
 *
 * Quota (Pro: 2,000 a day, 60 a minute): both calls go through the Next data
 * cache, shared by every server instance. Station positions are kept 7 days
 * (they hardly move); prices are kept `FUELO_PRICE_CACHE_MINUTES` (default 60).
 * A point is rounded to about 100 m, so nearby stops share one lookup.
 */
import { fueloAuthHeaders } from "@/lib/fuel-prices/fuelo";
import { FUELO_ROOT } from "@/lib/fuel-prices/fuelo-data-cache";
import { haversineKm } from "@/lib/geo/haversine";
import type { KnownPrice, PriceFuel } from "@/lib/fuel-prices/types";

/** Countries Fuelo covers (its `CountryCode` list), upper case. */
export const FUELO_COUNTRIES = new Set(
  "AT BA BE BG CH CZ DE EE ES FR GB GR HR HU IE IT LT LV ME MK NL PL PT RO RS SI SK TR".split(" ")
);

/** A Fuelo station counts as the map's station within this distance. */
export const FUELO_MATCH_KM = 0.25;
const NEARBY_RADIUS_KM = 0.5;
const NEARBY_REVALIDATE_SEC = 7 * 86_400;

type Env = Record<string, string | undefined>;

export function fueloKey(env: Env = process.env): string {
  return (env.FUELO_API_KEY ?? "").trim();
}

/** Seconds a station's prices are reused before Fuelo is asked again. */
export function fueloPriceCacheSec(env: Env = process.env): number {
  const minutes = Number(env.FUELO_PRICE_CACHE_MINUTES);
  return Number.isFinite(minutes) && minutes >= 5 ? Math.round(minutes * 60) : 3600;
}

/** Station prices are on unless `FUELO_STATION_PRICES` is 0, false or off (e.g. back on the free plan). */
export function fueloStationPricesEnabled(env: Env = process.env): boolean {
  if (!fueloKey(env)) return false;
  const flag = (env.FUELO_STATION_PRICES ?? "").trim().toLowerCase();
  return !["0", "false", "off", "no"].includes(flag);
}

export function fueloFuelCode(fuel: PriceFuel): "diesel" | "gasoline" | "lpg" {
  if (fuel === "petrol") return "gasoline";
  if (fuel === "lpg") return "lpg";
  return "diesel";
}

/** No fuel filter, so one cached lookup serves diesel, petrol and LPG alike. */
export function fueloNearbyUrl(lat: number, lng: number): string {
  const params = new URLSearchParams({
    lat: lat.toFixed(3),
    lon: lng.toFixed(3),
    radius: String(NEARBY_RADIUS_KM),
    limit: "10",
  });
  return `${FUELO_ROOT}/v2/gasstations/nearby?${params.toString()}`;
}

export interface FueloNearbyStation {
  id: number;
  lat: number;
  lng: number;
  name: string | null;
  brand: string | null;
}

export function parseNearby(payload: unknown): FueloNearbyStation[] {
  const data = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const rows: FueloNearbyStation[] = [];
  for (const raw of data) {
    if (!raw || typeof raw !== "object") continue;
    const row = raw as Record<string, unknown>;
    const id = Number(row.id);
    const lat = Number(row.lat);
    const lng = Number(row.lon);
    if (!Number.isInteger(id) || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    rows.push({
      id,
      lat,
      lng,
      name: typeof row.name === "string" ? row.name : null,
      brand: typeof row.brand === "string" ? row.brand : null,
    });
  }
  return rows;
}

export interface FueloStationPrice {
  amount: number;
  currency: string;
  updatedAt: string | null;
}

/** The price of one fuel from a `/prices` answer; null when the station is closed or has none. */
export function parseStationPrice(payload: unknown, fuel: PriceFuel): FueloStationPrice | null {
  const data = (payload as { data?: unknown } | null)?.data as Record<string, unknown> | undefined;
  if (!data || data.active === false || !Array.isArray(data.prices)) return null;
  const code = fueloFuelCode(fuel);
  const row = (data.prices as Array<Record<string, unknown>>).find((p) => p?.fuel === code);
  const amount = row?.price;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return null;
  if (row?.unit && row.unit !== "L") return null;
  return {
    amount,
    currency: typeof data.currency === "string" ? data.currency : "EUR",
    updatedAt: typeof row?.updated_at === "string" ? row.updated_at : null,
  };
}

function nearestStation(
  stations: FueloNearbyStation[],
  point: { lat: number; lng: number }
): FueloNearbyStation | null {
  let best: { station: FueloNearbyStation; km: number } | null = null;
  for (const station of stations) {
    const km = haversineKm(point, { lat: station.lat, lng: station.lng });
    if (km <= FUELO_MATCH_KM && (!best || km < best.km)) best = { station, km };
  }
  return best?.station ?? null;
}

/**
 * What Fuelo last said about the account's day (`X-RateLimit-Remaining` /
 * `X-RateLimit-Reset`) and any 429 back-off. Kept per server: the header is
 * the account's real count, so one answer tells every caller how much is left.
 */
interface QuotaState {
  remaining: number | null;
  resetAtMs: number | null;
  pausedUntilMs: number;
}

const quota: QuotaState = { remaining: null, resetAtMs: null, pausedUntilMs: 0 };

/** Calls kept back for the planner: the station list stops below this. */
export const FUELO_LIST_RESERVE = 300;
/** The planner stops asking Fuelo below this many calls left today. */
export const FUELO_PLAN_RESERVE = 100;

export function noteFueloHeaders(headers: Headers, status: number, nowMs: number = Date.now()): void {
  const remaining = Number(headers.get("x-ratelimit-remaining"));
  const reset = Number(headers.get("x-ratelimit-reset"));
  if (headers.has("x-ratelimit-remaining") && Number.isFinite(remaining)) {
    quota.remaining = remaining;
    quota.resetAtMs = Number.isFinite(reset) && reset > 0 ? reset * 1000 : null;
  }
  if (status === 429) {
    const retry = Number(headers.get("retry-after"));
    const waitMs = Number.isFinite(retry) && retry > 0 ? retry * 1000 : 60_000;
    // A daily quota answer (remaining 0) waits for the reset, a minute limit for Retry-After.
    quota.pausedUntilMs =
      quota.remaining === 0 && quota.resetAtMs ? quota.resetAtMs : nowMs + waitMs;
  }
}

/** True while Fuelo may still be asked with `reserve` calls kept back. */
export function fueloHasQuota(reserve: number, nowMs: number = Date.now()): boolean {
  if (nowMs < quota.pausedUntilMs) return false;
  if (quota.remaining == null) return true;
  // After the UTC reset the last count is stale: a new day starts full.
  if (quota.resetAtMs != null && nowMs >= quota.resetAtMs) return true;
  return quota.remaining > reserve;
}

/** For tests and `/api/config/status`-like views; never holds a key. */
export function fueloQuotaSnapshot(): Readonly<QuotaState> {
  return { ...quota };
}

export function resetFueloQuotaForTests(): void {
  quota.remaining = null;
  quota.resetAtMs = null;
  quota.pausedUntilMs = 0;
}

export interface FueloDeps {
  fetchImpl?: typeof fetch;
  env?: Env;
  /** Turns a price in national money into euro; null drops it (no guessed rate). */
  toEuro: (amount: number, currency: string) => Promise<number | null>;
}

async function getJson(
  url: string,
  revalidate: number,
  deps: FueloDeps,
  key: string
): Promise<unknown | null> {
  try {
    const response = await (deps.fetchImpl ?? fetch)(url, {
      headers: fueloAuthHeaders(key),
      signal: AbortSignal.timeout(10_000),
      next: { revalidate, tags: ["fuelo-station"] },
    });
    noteFueloHeaders(response.headers, response.status);
    if (!response.ok) {
      if (response.status === 403 || response.status === 429) {
        console.warn(`[fuelo] ${response.status} on ${new URL(url).pathname}`);
      }
      return null;
    }
    return await response.json();
  } catch {
    return null;
  }
}

/** The matching Fuelo station and its raw `/prices` answer (both cached), or null. */
async function stationAndPrices(
  point: { lat: number; lng: number; countryCode: string | null },
  deps: FueloDeps
): Promise<{ station: FueloNearbyStation; payload: unknown } | null> {
  const env = deps.env ?? process.env;
  if (!fueloStationPricesEnabled(env)) return null;
  const country = point.countryCode?.toUpperCase() ?? "";
  if (!FUELO_COUNTRIES.has(country)) return null;
  const key = fueloKey(env);
  const nearby = parseNearby(
    await getJson(fueloNearbyUrl(point.lat, point.lng), NEARBY_REVALIDATE_SEC, deps, key)
  );
  const station = nearestStation(nearby, point);
  if (!station) return null;
  const payload = await getJson(
    `${FUELO_ROOT}/v2/gasstations/${station.id}/prices`,
    fueloPriceCacheSec(env),
    deps,
    key
  );
  return payload ? { station, payload } : null;
}

async function inEuro(price: FueloStationPrice, deps: FueloDeps): Promise<number | null> {
  const euros =
    price.currency.toUpperCase() === "EUR" ? price.amount : await deps.toEuro(price.amount, price.currency);
  return euros == null ? null : Math.round(euros * 1000) / 1000;
}

/**
 * The Fuelo price of the station at `point`, in euro, or null (no key, no
 * matching station, no price, unknown currency, any error).
 */
export async function fueloStationPrice(
  point: { lat: number; lng: number; countryCode: string | null },
  fuel: PriceFuel,
  deps: FueloDeps
): Promise<KnownPrice | null> {
  const found = await stationAndPrices(point, deps);
  if (!found) return null;
  const price = parseStationPrice(found.payload, fuel);
  if (!price) return null;
  const amount = await inEuro(price, deps);
  if (amount == null) return null;
  return {
    amount,
    currency: "EUR",
    unit: "L",
    source: "fuelo",
    observedAt: price.updatedAt ?? new Date().toISOString(),
    stationName: found.station.name,
    brand: found.station.brand,
    lat: found.station.lat,
    lng: found.station.lng,
  };
}

export interface FueloStationPrices {
  diesel: number | null;
  petrol95: number | null;
  lpg: number | null;
  observedAt: string | null;
}

/** Diesel, petrol and LPG of the station at `point` from one pair of cached calls (station list). */
export async function fueloAllPrices(
  point: { lat: number; lng: number; countryCode: string | null },
  deps: FueloDeps
): Promise<FueloStationPrices | null> {
  const found = await stationAndPrices(point, deps);
  if (!found) return null;
  const read = async (fuel: PriceFuel) => {
    const price = parseStationPrice(found.payload, fuel);
    return price ? { amount: await inEuro(price, deps), at: price.updatedAt } : null;
  };
  const [diesel, petrol95, lpg] = await Promise.all([read("diesel"), read("petrol"), read("lpg")]);
  if (diesel?.amount == null && petrol95?.amount == null && lpg?.amount == null) return null;
  return {
    diesel: diesel?.amount ?? null,
    petrol95: petrol95?.amount ?? null,
    lpg: lpg?.amount ?? null,
    observedAt: diesel?.at ?? petrol95?.at ?? lpg?.at ?? null,
  };
}

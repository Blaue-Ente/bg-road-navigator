import { describe, expect, it, vi } from "vitest";
import {
  fueloAllPrices,
  fueloHasQuota,
  noteFueloHeaders,
  resetFueloQuotaForTests,
  fueloNearbyUrl,
  fueloPriceCacheSec,
  fueloStationPrice,
  fueloStationPricesEnabled,
  parseStationPrice,
} from "@/lib/fuel-prices/fuelo-stations";

const env = { FUELO_API_KEY: "fk_test" };
const point = { lat: 42.6977, lng: 23.3219, countryCode: "BG" };

function fakeFetch(prices: unknown, nearby: unknown = {
  data: [
    { id: 7, lat: 42.6978, lon: 23.322, brand: "Shell", name: "Shell Sofia" },
    { id: 8, lat: 42.71, lon: 23.34, brand: "OMV", name: "Far away" },
  ],
}) {
  return vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
    const body = String(url).includes("/nearby") ? nearby : prices;
    return new Response(JSON.stringify(body), { status: 200 });
  });
}

const pricesBody = {
  data: {
    gasstation_id: 7,
    country: "bg",
    active: true,
    currency: "EUR",
    prices: [
      { fuel: "diesel", unit: "L", price: 1.55, updated_at: "2026-12-16T08:00:00Z" },
      { fuel: "gasoline", unit: "L", price: 1.49, updated_at: "2026-12-16T07:00:00Z" },
      { fuel: "lpg", unit: "L", price: null, updated_at: null },
    ],
  },
};

describe("Fuelo station prices", () => {
  it("is on with a key unless switched off", () => {
    expect(fueloStationPricesEnabled({})).toBe(false);
    expect(fueloStationPricesEnabled(env)).toBe(true);
    expect(fueloStationPricesEnabled({ ...env, FUELO_STATION_PRICES: "off" })).toBe(false);
  });

  it("keeps prices an hour by default", () => {
    expect(fueloPriceCacheSec({})).toBe(3600);
    expect(fueloPriceCacheSec({ FUELO_PRICE_CACHE_MINUTES: "120" })).toBe(7200);
    expect(fueloPriceCacheSec({ FUELO_PRICE_CACHE_MINUTES: "1" })).toBe(3600);
  });

  it("rounds the nearby point so close stops share one cached lookup", () => {
    expect(fueloNearbyUrl(42.69771, 23.32191)).toBe(fueloNearbyUrl(42.69769, 23.32189));
    expect(fueloNearbyUrl(42.69771, 23.32191)).not.toContain("fuel=");
  });

  it("reads one fuel and skips closed stations", () => {
    expect(parseStationPrice(pricesBody, "petrol")?.amount).toBe(1.49);
    expect(parseStationPrice(pricesBody, "lpg")).toBeNull();
    expect(parseStationPrice({ data: { ...pricesBody.data, active: false } }, "diesel")).toBeNull();
  });

  it("matches the nearest station within 250 m and caches its price for an hour", async () => {
    const fetchImpl = fakeFetch(pricesBody);
    const price = await fueloStationPrice(point, "diesel", { fetchImpl: fetchImpl as typeof fetch, env, toEuro: async () => null });
    expect(price).toMatchObject({ amount: 1.55, source: "fuelo", stationName: "Shell Sofia" });
    const pricesCall = fetchImpl.mock.calls.find(([url]) => String(url).includes("/gasstations/7/prices"));
    expect((pricesCall?.[1] as { next?: { revalidate?: number } }).next?.revalidate).toBe(3600);
  });

  it("gives nothing when no station is close, outside Fuelo's countries, or without a key", async () => {
    const far = fakeFetch(pricesBody, { data: [{ id: 8, lat: 42.71, lon: 23.34 }] });
    expect(await fueloStationPrice(point, "diesel", { fetchImpl: far as typeof fetch, env, toEuro: async () => null })).toBeNull();
    const fetchImpl = fakeFetch(pricesBody);
    expect(await fueloStationPrice({ ...point, countryCode: "US" }, "diesel", { fetchImpl: fetchImpl as typeof fetch, env, toEuro: async () => null })).toBeNull();
    expect(await fueloStationPrice(point, "diesel", { fetchImpl: fetchImpl as typeof fetch, env: {}, toEuro: async () => null })).toBeNull();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("converts national money and drops a price with no known rate", async () => {
    const rsd = { data: { ...pricesBody.data, currency: "RSD", prices: [{ fuel: "diesel", unit: "L", price: 200, updated_at: null }] } };
    const converted = await fueloStationPrice({ ...point, countryCode: "RS" }, "diesel", {
      fetchImpl: fakeFetch(rsd) as typeof fetch,
      env,
      toEuro: async (amount) => amount / 117.2,
    });
    expect(converted?.amount).toBeCloseTo(1.706, 3);
    const unknown = await fueloStationPrice({ ...point, countryCode: "RS" }, "diesel", {
      fetchImpl: fakeFetch(rsd) as typeof fetch,
      env,
      toEuro: async () => null,
    });
    expect(unknown).toBeNull();
  });

  it("reads every fuel from one pair of calls for the station list", async () => {
    const fetchImpl = fakeFetch(pricesBody);
    const all = await fueloAllPrices(point, { fetchImpl: fetchImpl as typeof fetch, env, toEuro: async () => null });
    expect(all).toEqual({ diesel: 1.55, petrol95: 1.49, lpg: null, observedAt: "2026-12-16T08:00:00Z" });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });
});

describe("Fuelo daily quota", () => {
  const now = Date.parse("2026-12-18T12:00:00Z");
  const reset = Date.parse("2026-12-19T00:00:00Z") / 1000;

  it("is open until Fuelo has said anything", () => {
    resetFueloQuotaForTests();
    expect(fueloHasQuota(300, now)).toBe(true);
  });

  it("keeps a reserve from the remaining count Fuelo sends", () => {
    resetFueloQuotaForTests();
    noteFueloHeaders(
      new Headers({ "X-RateLimit-Remaining": "250", "X-RateLimit-Reset": String(reset) }),
      200,
      now
    );
    expect(fueloHasQuota(300, now)).toBe(false);
    expect(fueloHasQuota(100, now)).toBe(true);
    // A new UTC day starts full again.
    expect(fueloHasQuota(300, reset * 1000 + 1)).toBe(true);
  });

  it("backs off after a 429 for Retry-After, or until the reset when the day is spent", () => {
    resetFueloQuotaForTests();
    noteFueloHeaders(new Headers({ "Retry-After": "20" }), 429, now);
    expect(fueloHasQuota(0, now + 10_000)).toBe(false);
    expect(fueloHasQuota(0, now + 21_000)).toBe(true);

    resetFueloQuotaForTests();
    noteFueloHeaders(
      new Headers({ "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": String(reset), "Retry-After": "60" }),
      429,
      now
    );
    expect(fueloHasQuota(0, now + 3_600_000)).toBe(false);
    expect(fueloHasQuota(0, reset * 1000)).toBe(true);
    resetFueloQuotaForTests();
  });
});

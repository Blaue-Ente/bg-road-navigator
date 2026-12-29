/** What a country's money is, and turning it into euro without a connection. */

export const COUNTRY_CURRENCY: Record<string, string> = {
  TR: "TRY",
  RO: "RON",
  RS: "RSD",
  MK: "MKD",
  AL: "ALL",
  BA: "BAM",
  HU: "HUF",
};

/** Every other country in the guide pays in euro. */
export function currencyOf(country: string): string {
  return COUNTRY_CURRENCY[country] ?? "EUR";
}

/** Fixed by law, so it never grows old. */
const PEGGED: Record<string, number> = { BAM: 1.95583 };

/** Used until the first update: units per euro (ECB; Bank of Albania for the lek). */
export const BUILT_IN_RATES = {
  date: "2026-12-28",
  rates: { TRY: 55.1446, RON: 5.3487, HUF: 365.85, RSD: 117.2, MKD: 61.5, ALL: 89.37 } as Record<
    string,
    number
  >,
};

export interface SavedRates {
  date: string;
  rates: Record<string, number>;
  /** Days of the rates that come from another source than the rest. */
  dates?: Record<string, string>;
}

export interface UsedRate {
  perEuro: number;
  /** Null for a fixed rate and for the driver's own. */
  date: string | null;
  kind: "own" | "fixed" | "market";
}

const usable = (rate: number | undefined): rate is number =>
  rate !== undefined && Number.isFinite(rate) && rate > 0;

/** The driver's own rate first, then the newer of the saved and the built-in one. */
export function rateFor(
  currency: string,
  saved: SavedRates | null,
  own: Record<string, number>
): UsedRate | null {
  if (usable(own[currency])) return { perEuro: own[currency], date: null, kind: "own" };
  if (usable(PEGGED[currency])) return { perEuro: PEGGED[currency], date: null, kind: "fixed" };
  const builtIn = BUILT_IN_RATES.rates[currency];
  const kept = saved?.rates[currency];
  if (saved && usable(kept)) {
    const date = saved.dates?.[currency] ?? saved.date;
    if (!usable(builtIn) || date >= BUILT_IN_RATES.date) return { perEuro: kept, date, kind: "market" };
  }
  return usable(builtIn) ? { perEuro: builtIn, date: BUILT_IN_RATES.date, kind: "market" } : null;
}

/**
 * An amount as people write it: "1.250,50", "1,250.50", "1 250" and "12,5".
 * A single separator before exactly three digits groups thousands ("1.250" on a
 * Turkish price tag is one thousand two hundred and fifty).
 */
export function parseAmount(text: string): number | null {
  const raw = text.replace(/[\s\u00a0\u202f']/g, "");
  if (!/^\d[\d.,]*$|^[.,]\d+$/.test(raw)) return null;
  const last = Math.max(raw.lastIndexOf("."), raw.lastIndexOf(","));
  let clean = raw;
  if (last >= 0) {
    const mark = raw[last]!;
    const other = mark === "." ? "," : ".";
    const count = raw.split(mark).length - 1;
    const after = raw.length - last - 1;
    const groups =
      count > 1 || (!raw.includes(other) && after === 3 && /^[1-9]\d{0,2}[.,]/.test(raw));
    const whole = raw.slice(0, last).replace(/[.,]/g, "");
    clean = groups ? raw.replace(/[.,]/g, "") : `${whole || "0"}.${raw.slice(last + 1) || "0"}`;
  }
  const value = Number(clean);
  return Number.isFinite(value) ? value : null;
}

/** Round amounts worth knowing by heart, about 1 to 100 euro each. */
export function usualAmounts(perEuro: number): number[] {
  return [1, 2, 5, 10, 20, 50].map((euro) => {
    const amount = euro * perEuro;
    const size = 10 ** Math.floor(Math.log10(amount));
    const step = [1, 2, 5, 10].reduce((best, next) =>
      Math.abs(next * size - amount) < Math.abs(best * size - amount) ? next : best
    );
    return step * size;
  }).filter((value, index, all) => all.indexOf(value) === index);
}

const DAY_MS = 86_400_000;
/** Old enough to say so; the lira moves within days. */
export function rateIsOld(date: string | null, now: number): boolean {
  if (!date) return false;
  const at = Date.parse(date);
  return !Number.isFinite(at) || now - at > 7 * DAY_MS;
}

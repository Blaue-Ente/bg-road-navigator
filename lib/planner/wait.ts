import { CURRENT_WAIT_MAX_AGE_MS, isCurrentReading } from "@/lib/borders/freshness";
import { HATARINFO_ATTRIBUTION } from "@/lib/constants/border-official-links";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog, type Locale } from "@/lib/i18n/locale";
import type {
  NakordoniAttribution,
  WaitEstimate,
  WaitSource,
} from "@/lib/planner/types";

export const NAKORDONI_ATTRIBUTION: NakordoniAttribution = {
  text: "Data by nakordoni.eu",
  href: "https://nakordoni.eu/",
  terms: "https://nakordoni.eu/en/p/developer_api_terms",
};

export interface ForecastPoint {
  at: string | null;
  hour: number | null;
  waitMin: number | null;
  queue: number | null;
}

export interface DayStatsMatrix {
  timeZone: string;
  /** matrix[monday=0][hour] typical queue median. */
  matrix: number[][];
  quality: "high" | "low" | null;
  generatedAt: string | null;
}

export interface CurrentQueue {
  waitMin: number | null;
  queueNow: number | null;
  quality: "high" | "low" | null;
  observedAt: string | null;
  ageMin: number | null;
}

export interface ExpectedWaitInput {
  eta: Date;
  now: Date;
  forecast: ForecastPoint[] | null;
  dayStats: DayStatsMatrix | null;
  current: CurrentQueue | null;
  /** 24 local hours from our own crossing table. Not Nakordoni data. */
  localTypical: number[] | null;
  timeZone?: string;
  /**
   * False when the crossing's markets are not in NAKORDONI_LICENSED_MARKETS.
   * Nakordoni cache is ignored and the local table is the wait.
   */
  licensed?: boolean;
  /** Live TomTom delay near the crossing, minutes. */
  trafficDelayMin?: number | null;
  /**
   * Indicative car wait from Hungarian Police Hárinfó.
   * Used for a Serbia–Hungary crossing ahead of the local typical table.
   */
  hatarinfo?: {
    minutes: number;
    band: "under_15" | "measured";
    observedAt: string | null;
  } | null;
  locale?: Locale;
}

const FORECAST_WINDOW_MS = 75 * 60 * 1000;

/** Nakordoni's wait for an empty queue, and what each car adds (its own readings: 0 cars 15 min, 2 cars 35, 14 cars 155). */
const EMPTY_QUEUE_MIN = 15;
const MIN_PER_CAR = 10;
/** A queue longer than any seen is not stretched without end. */
const MAX_FROM_CARS_MIN = 240;

/**
 * Minutes for a queue counted in cars. Nakordoni's forecast and weekly
 * statistics give cars ("unit": "cars"), only its readings give minutes. The
 * crossing's own latest reading, however old, sets its pace per car.
 */
export function minutesFromCars(cars: number, reading: CurrentQueue | null): number {
  const pace =
    reading?.waitMin != null && reading.queueNow != null && reading.queueNow >= 3
      ? Math.min(15, Math.max(3, (reading.waitMin - EMPTY_QUEUE_MIN) / reading.queueNow))
      : MIN_PER_CAR;
  return Math.min(MAX_FROM_CARS_MIN, EMPTY_QUEUE_MIN + Math.max(0, cars) * pace);
}

/**
 * Nakordoni counts cars at some crossings and only simulates the queue at
 * others (`data_quality: "low"`: "a model estimate, not observations").
 * Simulated numbers are never used: they are not the state of the border.
 */
function isCounted(input: ExpectedWaitInput): boolean {
  return (input.dayStats?.quality ?? input.current?.quality) === "high";
}

/**
 * Wait at the moment the driver reaches the crossing. A reading under an hour
 * old for an arrival within the hour, then the forecast, then the typical
 * weekday/hour, then the local table. Missing data stays zero and says so.
 */
export function expectedWait(request: ExpectedWaitInput): WaitEstimate {
  const input =
    request.hatarinfo && !isCurrentReading(request.hatarinfo.observedAt, request.now)
      ? { ...request, hatarinfo: null }
      : request;
  const locale = input.locale ?? "bg";
  const wait =
    input.licensed === false
      ? input.hatarinfo
        ? hatarinfoWait(input, locale)
        : unlicensedWait(input, locale)
      : expectedWaitLicensed(input, locale);
  return attachWaitClock(input, wait);
}

function expectedWaitLicensed(
  input: ExpectedWaitInput,
  locale: Locale
): WaitEstimate {
  const w = catalog(locale).planner.wait;
  const counted = isCounted(input);
  const reading = input.current;

  if (
    counted &&
    reading &&
    (reading.waitMin != null || reading.queueNow != null) &&
    isCurrentReading(reading.observedAt, input.now) &&
    input.eta.getTime() - input.now.getTime() <= CURRENT_WAIT_MAX_AGE_MS
  ) {
    return finish(
      {
        source: "current",
        minutes: reading.waitMin ?? minutesFromCars(reading.queueNow ?? 0, null),
        quality: "high",
        queueNow: reading.queueNow,
        observedAt: reading.observedAt,
        ageMin: ageMinutes(reading.observedAt, input.now),
        label: w.currentCache,
      },
      locale
    );
  }

  const forecast = matchForecast(
    counted ? input.forecast : null,
    input.eta,
    input.timeZone ?? "Europe/Sofia",
    reading
  );

  if (forecast) {
    return finish(
      {
        source: "forecast",
        minutes: forecast.minutes,
        quality: null,
        queueNow: forecast.queue,
        observedAt: forecast.at,
        ageMin: ageMinutes(forecast.at, input.now),
        label: w.forecastArrival,
      },
      locale
    );
  }

  const typical = matchDayStats(counted ? input.dayStats : null, input.eta);
  if (typical != null) {
    return finish(
      {
        source: "day_stats",
        minutes: minutesFromCars(typical.cars, reading),
        quality: input.dayStats?.quality ?? null,
        queueNow: null,
        observedAt: input.dayStats?.generatedAt ?? null,
        ageMin: ageMinutes(input.dayStats?.generatedAt ?? null, input.now),
        label: w.dayStats,
      },
      locale
    );
  }

  if (input.hatarinfo) return hatarinfoWait(input, locale);

  const local = localTypicalMinutes(
    input.localTypical,
    input.eta,
    input.timeZone ?? "Europe/Sofia"
  );
  if (local != null) {
    return {
      source: "local_typical",
      estimate: true,
      minutes: local,
      metric: "wait_min",
      quality: null,
      queue_now: null,
      observed_at: null,
      age_min: null,
      age_label: formatAge(null, locale),
      label_bg: w.localTypical,
      attribution: null,
    };
  }

  return unavailableWait(locale, w.noWaitData);
}

function unavailableWait(locale: Locale, label: string): WaitEstimate {
  const w = catalog(locale).planner.wait;
  return {
    source: "unavailable",
    estimate: true,
    minutes: 0,
    metric: "none",
    quality: null,
    queue_now: null,
    observed_at: null,
    age_min: null,
    age_label: formatAge(null, locale, w.noData),
    label_bg: label,
    attribution: null,
  };
}

function attachWaitClock(
  input: ExpectedWaitInput,
  wait: WaitEstimate
): WaitEstimate {
  if (wait.metric === "none" || wait.source === "unavailable") {
    return {
      ...wait,
      eta_iso: input.eta.toISOString(),
      now_minutes: null,
    };
  }
  const nowWait = expectedWaitAtEtaOnly(input, input.now);
  // "Now" is said only from a real reading, never from a table or a forecast.
  const measuredNow = nowWait.source === "current" || nowWait.source === "hatarinfo";
  const nowMinutes =
    measuredNow && nowWait.minutes !== wait.minutes ? nowWait.minutes : null;
  return {
    ...wait,
    eta_iso: input.eta.toISOString(),
    now_minutes: nowMinutes,
    now_observed_at: nowMinutes == null ? null : nowWait.observed_at,
  };
}

/** Internal: wait at `eta` without re-attaching clock fields (avoids recursion). */
function expectedWaitAtEtaOnly(
  input: ExpectedWaitInput,
  eta: Date
): WaitEstimate {
  const locale = input.locale ?? "bg";
  if (input.licensed === false) {
    if (input.hatarinfo) return hatarinfoWait({ ...input, eta }, locale);
    return unlicensedWait({ ...input, eta }, locale);
  }
  return expectedWaitLicensed({ ...input, eta }, locale);
}

function hatarinfoWait(input: ExpectedWaitInput, locale: Locale): WaitEstimate {
  const w = catalog(locale).planner.wait;
  const reading = input.hatarinfo!;
  const traffic = trafficDelay(input);
  const band =
    reading.band === "under_15"
      ? w.hatarinfoUnder15
      : formatTemplate(w.hatarinfoMinutes, {
          minutes: String(Math.round(reading.minutes)),
        });
  const age = ageMinutes(reading.observedAt, input.now);
  return {
    source: "hatarinfo",
    estimate: true,
    minutes: Math.max(0, Math.round(reading.minutes)),
    metric: "wait_min",
    quality: null,
    queue_now: null,
    observed_at: reading.observedAt,
    age_min: age,
    age_label: formatAge(age, locale),
    label_bg: `${band}${w.hatarinfoDisclaimer}`,
    attribution: HATARINFO_ATTRIBUTION,
    traffic_delay_min: traffic,
  };
}

function trafficDelay(input: ExpectedWaitInput): number | null {
  if (input.trafficDelayMin == null || input.trafficDelayMin <= 0) return null;
  return Math.round(input.trafficDelayMin);
}

function unlicensedWait(input: ExpectedWaitInput, locale: Locale): WaitEstimate {
  const w = catalog(locale).planner.wait;
  const local = localTypicalMinutes(
    input.localTypical,
    input.eta,
    input.timeZone ?? "Europe/Sofia"
  );
  const traffic =
    input.trafficDelayMin != null && input.trafficDelayMin > 0
      ? Math.round(input.trafficDelayMin)
      : null;
  const trafficNote =
    traffic == null
      ? ""
      : formatTemplate(w.tomtomDelay, { minutes: String(traffic) });
  if (local != null) {
    return {
      source: "local_typical",
      estimate: true,
      minutes: local,
      metric: "wait_min",
      quality: null,
      queue_now: null,
      observed_at: null,
      age_min: null,
      age_label: formatAge(null, locale, w.noNakordoniObservation),
      label_bg: formatTemplate(w.unlicensedTable, { traffic: trafficNote }),
      attribution: null,
      unlicensed_market: true,
      traffic_delay_min: traffic,
    };
  }
  return {
    source: "unavailable",
    estimate: true,
    minutes: 0,
    metric: "none",
    quality: null,
    queue_now: null,
    observed_at: null,
    age_min: null,
    age_label: formatAge(null, locale, w.noData),
    label_bg: formatTemplate(w.unlicensedNoData, { traffic: trafficNote }),
    attribution: null,
    unlicensed_market: true,
    traffic_delay_min: traffic,
  };
}

function finish(
  input: {
    source: WaitSource;
    minutes: number;
    quality: "high" | "low" | null;
    queueNow: number | null;
    observedAt: string | null;
    ageMin: number | null;
    label: string;
  },
  locale: Locale
): WaitEstimate {
  const age =
    input.ageMin == null ? null : Math.max(0, Math.round(input.ageMin));
  return {
    source: input.source,
    estimate: true,
    minutes: Math.max(0, Math.round(input.minutes)),
    metric: "wait_min",
    quality: input.quality,
    queue_now: input.queueNow == null ? null : Math.round(input.queueNow),
    observed_at: input.observedAt,
    age_min: age,
    age_label: formatAge(age, locale),
    label_bg: input.label,
    attribution: NAKORDONI_ATTRIBUTION,
  };
}

export function formatAge(
  ageMin: number | null,
  locale: Locale = "bg",
  unknownOverride?: string
): string {
  const a = catalog(locale).planner.age;
  if (ageMin == null) return unknownOverride ?? a.unknown;
  if (ageMin < 2) return a.under2;
  if (ageMin < 60) {
    return formatTemplate(a.minutes, { minutes: String(ageMin) });
  }
  const hours = Math.round(ageMin / 60);
  if (hours < 48) {
    return formatTemplate(a.hours, { hours: String(hours) });
  }
  const days = Math.round(hours / 24);
  return formatTemplate(a.days, { days: String(days) });
}

function matchForecast(
  points: ForecastPoint[] | null,
  eta: Date,
  timeZone: string,
  reading: CurrentQueue | null
): { minutes: number; at: string | null; queue: number | null } | null {
  if (!points || points.length === 0) return null;
  const etaMs = eta.getTime();
  let best: { delta: number; point: ForecastPoint } | null = null;
  for (const point of points) {
    if (point.waitMin == null && point.queue == null) continue;
    if (point.at) {
      const delta = Math.abs(new Date(point.at).getTime() - etaMs);
      if (!Number.isFinite(delta)) continue;
      if (!best || delta < best.delta) best = { delta, point };
    }
  }
  if (best && best.delta <= FORECAST_WINDOW_MS) {
    const minutes = best.point.waitMin ?? minutesFromCars(best.point.queue ?? 0, reading);
    return { minutes, at: best.point.at, queue: best.point.queue };
  }

  const hour = zonedHour(eta, timeZone);
  const byHour = points.find(
    (point) => point.hour === hour && point.waitMin != null
  );
  if (!byHour || byHour.waitMin == null) return null;
  return { minutes: byHour.waitMin, at: byHour.at, queue: byHour.queue };
}

function matchDayStats(
  stats: DayStatsMatrix | null,
  eta: Date
): { cars: number } | null {
  if (!stats) return null;
  const parts = zonedParts(eta, stats.timeZone || "Europe/Sofia");
  if (!parts) return null;
  const row = stats.matrix[parts.dow];
  const cell = row?.[parts.hour];
  if (typeof cell !== "number" || !Number.isFinite(cell)) return null;
  return { cars: cell };
}

function ageMinutes(iso: string | null, now: Date): number | null {
  if (!iso) return null;
  const ms = now.getTime() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.round(ms / 60_000));
}

const WEEKDAYS: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

/** Local-hour index into `typical_wait_minutes`, Europe/Sofia by default. */
export function localTypicalMinutes(
  table: number[] | null,
  at: Date,
  timeZone = "Europe/Sofia"
): number | null {
  if (!table || table.length < 24) return null;
  const hour = zonedParts(at, timeZone)?.hour;
  if (hour == null) return null;
  const value = table[hour];
  return typeof value === "number" && Number.isFinite(value)
    ? Math.round(value)
    : null;
}

/** Rounded local hour label for wait subtitles (e.g. 14:00). */
export function formatZonedHourLabel(
  at: Date,
  timeZone = "Europe/Sofia"
): string {
  const hour = zonedParts(at, timeZone)?.hour;
  if (hour == null) return "";
  return `${String(hour).padStart(2, "0")}:00`;
}

export function zonedParts(
  date: Date,
  timeZone: string
): { dow: number; hour: number } | null {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(date);
    const weekday = parts.find((part) => part.type === "weekday")?.value ?? "";
    const hourRaw = parts.find((part) => part.type === "hour")?.value ?? "";
    const dow = WEEKDAYS[weekday];
    let hour = Number(hourRaw);
    if (hour === 24) hour = 0;
    if (dow == null || !Number.isInteger(hour) || hour < 0 || hour > 23)
      return null;
    return { dow, hour };
  } catch {
    return null;
  }
}

function zonedHour(date: Date, timeZone: string): number {
  return zonedParts(date, timeZone)?.hour ?? date.getUTCHours();
}

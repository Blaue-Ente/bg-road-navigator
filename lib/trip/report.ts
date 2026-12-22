import { haversineKm } from "@/lib/geo/haversine";
import type { StopKind } from "@/lib/planner/types";
import { STOP_MIN_MS, isQueue, type TripRecording } from "@/lib/trip/recorder";

/** Shorter than this nothing was driven: no report. */
export const REPORT_MIN_KM = 1;
/** A stop this close to a planned one was that one. */
const PLANNED_KM = 1;

export interface ReportStop {
  /** Null until the place is looked up, or when it stays unknown. */
  name: string | null;
  /** Kinds of the planned stop it was; empty when it was not planned. */
  kinds: StopKind[];
  queue: boolean;
  fromMs: number;
  minutes: number;
  km: number;
  /** Only while the name is still to be looked up. */
  at?: { lng: number; lat: number } | null;
}

export interface TripReport {
  id: string;
  /** False when the driver ended the trip (or the page went away) before the end. */
  finished: boolean;
  origin: string;
  destination: string;
  startMs: number;
  endMs: number;
  km: number;
  totalMin: number;
  movingMin: number;
  standingMin: number;
  /** Average while moving. */
  avgKmh: number | null;
  stops: ReportStop[];
  plannedStops: number;
  plannedStopsUsed: number;
  missedStops: string[];
  borders: Array<{ id: string; minutes: number; reliable: boolean }>;
  /** Average-speed controls driven through; missing in older reports. */
  sections?: Array<{ name: string | null; limit: number | null; km: number; avgKmh: number; atMs: number }>;
  reroutes: number;
  /** From the kilometres and the car's consumption, never a measurement. */
  energy: { amount: number; unit: "l" | "kWh" };
  /** Null when the trip cannot fairly be compared with its plan. */
  plan: { km: number; driveMin: number; totalMin: number } | null;
  costEur: number | null;
  gapMin: number;
  gapKm: number;
  /** Null until worked out from `samples`, which are then dropped. */
  countries: Array<{ code: string; km: number }> | null;
  samples?: TripRecording["samples"] | null;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

/** The report of a recording as it stands at `endMs`; the recording is not changed. */
export function buildReport(
  data: TripRecording,
  endMs: number,
  finished: boolean
): TripReport | null {
  if (data.km < REPORT_MIN_KM) return null;
  // Standing at the end (parked, page left open) is not part of the trip.
  const stay = data.stay;
  const parked = stay && Math.max(stay.toMs, endMs) - stay.fromMs >= STOP_MIN_MS;
  const end = Math.max(data.startedAtMs, parked ? stay.fromMs : endMs);
  const totalMs = end - data.startedAtMs;
  const movingMs = Math.min(totalMs, data.movingMs);

  const atBorder = (stop: { fromMs: number; toMs: number }) =>
    data.borders.some((row) => stop.fromMs < row.endedAt && stop.toMs > row.startedAt);
  const used = new Set<string>();
  const stops: ReportStop[] = [];
  for (const stop of data.stops) {
    let planned: TripRecording["planned"]["stops"][number] | null = null;
    let best = PLANNED_KM;
    for (const candidate of data.planned.stops) {
      const km = haversineKm(stop, candidate);
      if (km <= best) {
        best = km;
        planned = candidate;
      }
    }
    if (planned) used.add(planned.id);
    else if (atBorder(stop)) continue; // Told as the wait at the border.
    const queue = !planned && isQueue(stop);
    stops.push({
      name: planned?.name ?? null,
      kinds: planned?.kinds ?? [],
      queue,
      fromMs: stop.fromMs,
      minutes: Math.round((stop.toMs - stop.fromMs) / 60_000),
      km: Math.round(stop.km),
      at: planned ? null : { lng: stop.lng, lat: stop.lat },
    });
  }

  const movingH = movingMs / 3_600_000;
  return {
    id: data.id,
    finished,
    origin: data.origin,
    destination: data.destination,
    startMs: data.startedAtMs,
    endMs: end,
    km: round1(data.km),
    totalMin: Math.round(totalMs / 60_000),
    movingMin: Math.round(movingMs / 60_000),
    standingMin: Math.round(totalMs / 60_000) - Math.round(movingMs / 60_000),
    avgKmh: movingH > 0.05 ? Math.round(data.km / movingH) : null,
    stops,
    plannedStops: data.planned.stops.length,
    plannedStopsUsed: used.size,
    missedStops: finished
      ? data.planned.stops.filter((stop) => !used.has(stop.id)).map((stop) => stop.name)
      : [],
    borders: data.borders.map(({ id, minutes, reliable }) => ({ id, minutes, reliable })),
    sections: (data.sections ?? []).map(({ name, limit, km, avgKmh, endedAtMs }) => ({
      name,
      limit,
      km,
      avgKmh,
      atMs: endedAtMs,
    })),
    reroutes: data.reroutes,
    energy: {
      amount: round1((data.km * data.planned.per100) / 100),
      unit: data.planned.energy === "charge" ? "kWh" : "l",
    },
    plan:
      finished && data.comparable
        ? {
            km: round1(data.planned.km),
            driveMin: Math.round(data.planned.driveMin),
            totalMin: Math.round(data.planned.totalMin),
          }
        : null,
    costEur: finished && data.comparable ? data.planned.costEur : null,
    gapMin: Math.round(data.gapMs / 60_000),
    gapKm: Math.round(data.gapKm),
    countries: null,
    samples: [...data.samples, ...(data.last ? [[data.last.lng, data.last.lat, data.km] as [number, number, number]] : [])],
  };
}

/** Kilometres per country, in the order they were driven through. */
export function countriesFromSamples(
  samples: TripRecording["samples"],
  countryAt: (lng: number, lat: number) => string | null
): Array<{ code: string; km: number }> {
  const out = new Map<string, number>();
  for (let i = 1; i < samples.length; i++) {
    const [lng, lat, km] = samples[i]!;
    const code = countryAt(lng, lat) ?? countryAt(samples[i - 1]![0], samples[i - 1]![1]);
    if (!code) continue;
    out.set(code, (out.get(code) ?? 0) + km - samples[i - 1]![2]);
  }
  return [...out].map(([code, km]) => ({ code, km: Math.round(km) })).filter((row) => row.km >= 1);
}

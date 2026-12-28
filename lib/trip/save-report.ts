import type { Locale } from "@/lib/i18n/locale";
import { useTripReportsStore } from "@/lib/stores/trip-reports.store";
import type { TripRecorder, TripRecording } from "@/lib/trip/recorder";
import { buildReport, countriesFromSamples } from "@/lib/trip/report";

/** The trip being recorded, so a closed page or an empty battery loses little. */
export const RECORDING_KEY = "bg-road-trip-recording";
/** A recording touched this recently may belong to a trip in another tab. */
const FRESH_MS = 3 * 60_000;
/** Names are looked up for this many stops at most. */
const MAX_LOOKUPS = 5;

export function keepRecording(recorder: TripRecorder): void {
  try {
    localStorage.setItem(RECORDING_KEY, JSON.stringify(recorder.data));
  } catch {
    // Storage full or blocked: the report then needs the page to stay open.
  }
}

export function dropRecording(): void {
  try {
    localStorage.removeItem(RECORDING_KEY);
  } catch {
    // Nothing was kept then.
  }
}

/** Saves the report of a trip as it stands; the same trip again replaces it. */
export function saveReport(data: TripRecording, endMs: number, finished: boolean): boolean {
  const report = buildReport(data, endMs, finished);
  if (!report) return false;
  // Ending the trip after the arrival gives the same report again: keep the
  // one whose countries and places are already filled in.
  const kept = useTripReportsStore.getState().reports.find((row) => row.id === report.id);
  if (kept && kept.finished === finished && kept.km === report.km && kept.endMs === report.endMs) {
    return true;
  }
  useTripReportsStore.getState().save(report);
  return true;
}

/**
 * A recording left behind by a page that went away in the middle of a trip
 * becomes the report of an unfinished one.
 */
export function rescueRecording(nowMs: number, evenIfFresh = false): void {
  let data: TripRecording | null = null;
  try {
    data = JSON.parse(localStorage.getItem(RECORDING_KEY) ?? "null") as TripRecording | null;
  } catch {
    dropRecording();
    return;
  }
  if (!data) return;
  if (!evenIfFresh && nowMs - (data.lastFixMs ?? 0) < FRESH_MS) return;
  try {
    // A trip that did arrive already has its report, unless it drove on.
    const { id, km } = data;
    const known = useTripReportsStore
      .getState()
      .reports.some((row) => row.id === id && row.finished && row.km + 1 >= km);
    if (!known) saveReport(data, data.lastFixMs, false);
  } catch {
    // Written by another version of the app: nothing to save.
  }
  dropRecording();
}

/** The recording of the trip that began then, to go on with it. */
export function readRecording(startedAtMs: number): TripRecording | null {
  try {
    const data = JSON.parse(localStorage.getItem(RECORDING_KEY) ?? "null") as TripRecording | null;
    return data?.startedAtMs === startedAtMs ? data : null;
  } catch {
    return null;
  }
}

const busy = new Set<string>();

/**
 * Adds what needs a lookup: the countries (on the device) and the names of
 * stops that were not in the plan (our address service, a few points). Safe to
 * call again; what fails is tried the next time the report is opened.
 */
export async function completeReport(id: string, locale: Locale): Promise<void> {
  const store = useTripReportsStore.getState();
  const report = store.reports.find((row) => row.id === id);
  if (!report || busy.has(id)) return;
  const unnamed = report.stops.filter((stop) => stop.at);
  if (!report.samples && unnamed.length === 0) return;
  busy.add(id);
  try {
    if (report.samples) {
      const samples = report.samples;
      const { countryCodeAtPoint } = await import("@/lib/geo/countries-along-route");
      store.patch(id, (row) => ({
        ...row,
        countries: countriesFromSamples(samples, countryCodeAtPoint),
        samples: null,
      }));
    }
    const longest = [...unnamed].sort((a, b) => b.minutes - a.minutes).slice(0, MAX_LOOKUPS);
    const names = new Map<number, string | null>();
    for (const stop of unnamed) if (!longest.includes(stop)) names.set(stop.fromMs, null);
    for (const stop of longest) {
      const params = new URLSearchParams({
        lat: stop.at!.lat.toFixed(4),
        lng: stop.at!.lng.toFixed(4),
        lang: locale,
      });
      const response = await fetch(`/api/places/reverse?${params}`);
      if (!response.ok) continue;
      const { place } = (await response.json()) as { place: { label?: string } | null };
      names.set(stop.fromMs, place?.label ?? null);
    }
    store.patch(id, (row) => ({
      ...row,
      stops: row.stops.map((stop) =>
        names.has(stop.fromMs) ? { ...stop, name: names.get(stop.fromMs) ?? null, at: null } : stop
      ),
    }));
  } catch {
    // Offline: the page asks again.
  } finally {
    busy.delete(id);
  }
}

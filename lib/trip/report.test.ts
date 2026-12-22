import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bg } from "@/lib/i18n/locales/bg";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";
import { resolveTripPreferences } from "@/lib/planner/preferences";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useTripReportsStore } from "@/lib/stores/trip-reports.store";
import { TripRecorder, startRecording } from "@/lib/trip/recorder";
import { buildReport, countriesFromSamples } from "@/lib/trip/report";
import { reportText } from "@/lib/trip/report-text";
import { RECORDING_KEY, completeReport, keepRecording, rescueRecording, saveReport } from "@/lib/trip/save-report";

const T0 = Date.parse("2026-12-22T08:00:00.000Z");
const KM = 1 / 111.195;
/** A straight road north; the kilometre is the latitude. */
const at = (km: number) => ({ lng: 23, lat: 43 + km * KM });

function plan(): TripPlannerResult {
  return {
    generated_at: "2026-12-22T07:50:00.000Z",
    depart_at: "2026-12-22T08:00:00.000Z",
    preferences: resolveTripPreferences({}),
    vehicle: { consumption_per_100: 6, energy: "fuel" },
    costs: { total_eur: 80 },
    stops: [
      { id: "fuel", kinds: ["fuel"], title: "Fuel", place_name: "OMV", optional: false, coords: { lng: 23.003, lat: at(60).lat } },
      { id: "rest", kinds: ["rest"], title: "Rest", place_name: null, optional: false, coords: at(90) },
    ],
    route: {
      distance_km: 120,
      duration_min: 90,
      total_min: 120,
      arrive_at: "2026-12-22T10:00:00.000Z",
      origin: { label: "Видин", ...at(0) },
      destination: { label: "София", ...at(120) },
    },
  } as unknown as TripPlannerResult;
}

class Drive {
  readonly recorder: TripRecorder;
  t = T0;
  km = 0;
  constructor(startKm = 0) {
    this.recorder = new TripRecorder(startRecording(plan(), T0));
    this.km = startKm;
    this.fix();
  }
  fix(jitterM = 0) {
    this.recorder.observe({
      ...at(this.km + jitterM / 1000),
      atMs: this.t,
      accuracyM: 8,
      alongKm: this.km,
      offRouteM: 3,
      road: "a",
    });
  }
  /** One position every two seconds. */
  to(km: number, kmh: number) {
    while (this.km < km - 1e-9) {
      this.km = Math.min(km, this.km + kmh / 1800);
      this.t += 2_000;
      this.fix();
    }
    return this;
  }
  stand(minutes: number, positions = true) {
    const end = this.t + minutes * 60_000;
    if (!positions) {
      this.t = end;
      this.fix();
      return this;
    }
    for (let i = 0; this.t < end; i++) {
      this.t += 5_000;
      this.fix(i % 2 ? 9 : -9);
    }
    return this;
  }
  report(finished = true) {
    return buildReport(this.recorder.data, this.t, finished)!;
  }
}

describe("trip report", () => {
  it("adds up kilometres, driving and standing, and names the planned stop", () => {
    const report = new Drive().to(60, 90).stand(15).to(100, 90).stand(8).to(120, 90).report();
    expect(report.km).toBeCloseTo(120, 0);
    expect(report.movingMin).toBeGreaterThanOrEqual(79);
    expect(report.movingMin).toBeLessThanOrEqual(81);
    expect(report.totalMin).toBe(103);
    expect(report.standingMin).toBe(report.totalMin - report.movingMin);
    expect(report.avgKmh).toBeGreaterThanOrEqual(89);
    expect(report.stops.map((stop) => [stop.name, stop.minutes, stop.km])).toEqual([
      ["OMV", 15, 60],
      [null, 8, 100],
    ]);
    expect([report.plannedStopsUsed, report.plannedStops, report.missedStops]).toEqual([1, 2, ["Rest"]]);
    expect(report.energy).toEqual({ amount: 7.2, unit: "l" });
    expect(report.plan).toEqual({ km: 120, driveMin: 90, totalMin: 120 });
  });

  it("does not drive a metre from GPS noise while parked, and leaves parking at the end out", () => {
    const drive = new Drive().to(120, 90);
    const before = drive.report();
    drive.stand(60);
    const after = drive.report();
    expect(after.km).toBeCloseTo(before.km, 1);
    expect(Math.abs(after.totalMin - before.totalMin)).toBeLessThanOrEqual(1);
    expect(after.stops).toEqual([]);
  });

  it("fills a hole from the planned road and says so", () => {
    const drive = new Drive().to(20, 90);
    drive.km = 80;
    drive.t += 60 * 60_000;
    drive.fix();
    const report = drive.to(120, 90).report();
    expect(report.km).toBeCloseTo(120, 0);
    expect(report.gapMin).toBe(60);
    expect(report.gapKm).toBe(60);
    // 60 km at the planned 80 km/h is 45 minutes; the rest of the hour stood.
    expect(report.standingMin).toBeGreaterThanOrEqual(14);
    expect(report.standingMin).toBeLessThanOrEqual(16);
  });

  it("takes a silent phone at one place for a stop", () => {
    const report = new Drive().to(60, 90).stand(30, false).to(120, 90).report();
    expect(report.stops).toHaveLength(1);
    expect(report.stops[0]!.minutes).toBe(30);
    expect(report.gapMin).toBe(0);
  });

  it("joins a creeping queue and tells the border wait once", () => {
    const drive = new Drive().to(100, 90);
    const from = drive.t;
    for (let i = 1; i <= 6; i++) drive.stand(6).to(100 + i * 0.3, 20);
    const queue = drive.to(120, 90);
    expect(queue.report().stops.map((stop) => stop.queue)).toEqual([true]);
    expect(queue.report().stops[0]!.minutes).toBeGreaterThan(34);
    drive.recorder.border({ id: "kalotina", minutes: 38, startedAt: from, endedAt: from + 38 * 60_000, reliable: true });
    expect(queue.report().stops).toEqual([]);
    expect(queue.report().borders).toEqual([{ id: "kalotina", minutes: 38, reliable: true }]);
  });

  it("compares only a whole trip with its plan", () => {
    expect(new Drive(40).to(120, 90).report().plan).toBeNull();
    const early = new Drive().to(50, 90).report(false);
    expect([early.plan, early.costEur, early.missedStops]).toEqual([null, null, []]);
    expect(buildReport(new Drive().to(0.5, 30).recorder.data, T0 + 60_000, false)).toBeNull();
  });

  it("counts kilometres by country in travel order", () => {
    const samples = new Drive().to(120, 90).report().samples!;
    expect(countriesFromSamples(samples, (_, lat) => (lat < at(60).lat ? "BG" : "RS")).map((row) => row.code)).toEqual(["BG", "RS"]);
  });

  it("reads well in Bulgarian", () => {
    const text = reportText(new Drive().to(60, 90).stand(15).to(120, 90).report(), bg as unknown as MessageCatalog, "bg");
    expect(text.facts[0]).toEqual({ label: "Разстояние", value: "120 км" });
    expect(text.sections[0]!.lines[1]).toBe("Каране: план 1 ч 30 мин, 10 мин по-малко");
    expect(text.sections[1]!.lines[0]).toMatch(/OMV · 15 мин \(на 60 км\)/);
    expect(JSON.stringify(text)).not.toMatch(/[{}]\w+[}]/);
  });
});

describe("keeping the report", () => {
  const kept = new Map<string, string>();
  beforeEach(() => {
    kept.clear();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => kept.get(key) ?? null,
      setItem: (key: string, value: string) => void kept.set(key, value),
      removeItem: (key: string) => void kept.delete(key),
    });
    useTripReportsStore.setState({ reports: [] });
  });
  afterEach(() => vi.unstubAllGlobals());
  const reports = () => useTripReportsStore.getState().reports;

  it("turns a recording whose page went away into an unfinished report", () => {
    const drive = new Drive().to(50, 90);
    keepRecording(drive.recorder);
    rescueRecording(drive.t + 10_000);
    expect(reports()).toEqual([]);
    rescueRecording(drive.t + 10 * 60_000);
    expect(reports().map((row) => [row.finished, Math.round(row.km)])).toEqual([[false, 50]]);
    expect(kept.has(RECORDING_KEY)).toBe(false);
  });

  it("keeps the arrived report over a leftover recording, and looks places up once", async () => {
    const drive = new Drive().to(60, 90).to(100, 90).stand(8).to(120, 90);
    saveReport(drive.recorder.data, drive.t, true);
    const lookup = vi.fn(async () => new Response(JSON.stringify({ place: { label: "Враца" } })));
    vi.stubGlobal("fetch", lookup);
    await completeReport(reports()[0]!.id, "bg");
    await completeReport(reports()[0]!.id, "bg");
    expect(lookup).toHaveBeenCalledTimes(1);
    keepRecording(drive.recorder);
    rescueRecording(drive.t + 3_600_000);
    saveReport(drive.recorder.data, drive.t, true);
    expect(reports()).toHaveLength(1);
    expect(reports()[0]).toMatchObject({ finished: true, samples: null });
    expect(reports()[0]!.stops[0]).toMatchObject({ name: "Враца", at: null });
    expect(reports()[0]!.countries!.length).toBeGreaterThan(0);
  });
});

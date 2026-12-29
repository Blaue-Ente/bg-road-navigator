import { describe, expect, it } from "vitest";
import {
  SectionMeter,
  sectionAhead,
  sectionOnNewRoad,
  sectionsOnRoad,
  type SectionResult,
  type SpeedSection,
} from "@/lib/trip/section-control";

// A straight road north, a vertex every 111 m; one degree of latitude is about 111.2 km.
const line = Array.from({ length: 501 }, (_, i) => [23.5, 42 + i * 0.001] as [number, number]);
const KM = 0.1112;
const at = (i: number, off = 0): [number, number] => [23.5 + off, 42 + i * 0.001];
const section = (from: number, to: number, more: Partial<SpeedSection> = {}): SpeedSection => ({
  id: `s${from}-${to}`,
  from: at(from),
  to: at(to),
  limit: 140,
  km: null,
  name: null,
  ...more,
});

describe("sections on the planned road", () => {
  it("finds those driven through in their direction, not the other carriageway's", () => {
    const rows = sectionsOnRoad(line, 500 * KM, [section(200, 100), section(100, 200), section(300, 400)]);
    expect(rows.map((row) => row.id)).toEqual(["s100-200", "s300-400"]);
    expect(rows[0]!.fromKm).toBeCloseTo(100 * KM, 1);
    expect(rows[0]!.toKm).toBeCloseTo(200 * KM, 1);
  });

  it("leaves out a camera beside another road and a road of another length", () => {
    expect(sectionsOnRoad(line, 500 * KM, [section(100, 200, { from: at(100, 0.003) })])).toEqual([]);
    expect(sectionsOnRoad(line, 500 * KM, [section(100, 200, { km: 20 })])).toEqual([]);
    expect(sectionsOnRoad(line, 500 * KM, [section(100, 200, { km: 11.2 })])).toHaveLength(1);
  });

  it("keeps one of two mappings of the same control", () => {
    expect(sectionsOnRoad(line, 500 * KM, [section(100, 200), section(101, 201)])).toHaveLength(1);
  });

  it("tells a section two kilometres ahead", () => {
    const rows = sectionsOnRoad(line, 500 * KM, [section(100, 200)]);
    expect(sectionAhead(rows, rows[0]!.fromKm - 1.9)?.id).toBe("s100-200");
    expect(sectionAhead(rows, rows[0]!.fromKm - 2.1)).toBeNull();
    expect(sectionAhead(rows, rows[0]!.fromKm + 0.1)).toBeNull();
  });
});

describe("average speed in a section", () => {
  const rows = [
    { id: "a", name: "A", limit: 140, fromKm: 10, toKm: 20 },
    { id: "b", name: "B", limit: 140, fromKm: 20, toKm: 30 },
  ];
  /** Drives from km to km at the given speed, a fix every second. */
  function drive(meter: SectionMeter, clock: { ms: number }, from: number, to: number, kmh: number) {
    const done: SectionResult[] = [];
    for (let km = from; km < to; km += kmh / 3600) {
      const result = meter.observe({ alongKm: km, onRoad: true, atMs: clock.ms, road: "r" }, rows);
      if (result) done.push(result);
      clock.ms += 1000;
    }
    return done;
  }

  it("is the length over the time between the cameras, also with a stop inside", () => {
    const meter = new SectionMeter();
    const clock = { ms: 0 };
    expect(drive(meter, clock, 9, 15, 150)).toEqual([]);
    expect(meter.now).toMatchObject({ id: "a", avgKmh: 150 });
    expect(meter.now!.leftKm).toBeCloseTo(5, 1);
    clock.ms += 60_000; // A minute's stop lowers it: 10 km in 240 + 60 s.
    const done = drive(meter, clock, 15, 20.1, 150);
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ id: "a", km: 10, limit: 140 });
    expect(done[0]!.avgKmh).toBeGreaterThanOrEqual(119);
    expect(done[0]!.avgKmh).toBeLessThanOrEqual(121);
    // The next one begins at the same camera.
    expect(meter.now).toMatchObject({ id: "b" });
  });

  it("gives the exact average of a steady drive", () => {
    const done = drive(new SectionMeter(), { ms: 0 }, 9, 31, 137);
    expect(done.map((row) => [row.id, row.avgKmh])).toEqual([
      ["a", 137],
      ["b", 137],
    ]);
  });

  it("measures the part it saw when the first camera was passed unseen", () => {
    const meter = new SectionMeter();
    const clock = { ms: 0 };
    const seen = drive(meter, clock, 12, 20.1, 120);
    expect(seen).toMatchObject([{ id: "a", avgKmh: 120, partial: true }]);
    expect(seen[0]!.km).toBeCloseTo(8, 0);
    const late = new SectionMeter();
    drive(late, clock, 9, 19, 120);
    clock.ms += 90_000;
    expect(drive(late, clock, 22, 23, 120)).toEqual([]);
    expect(late.now).toMatchObject({ id: "b", avgKmh: 120 });
    expect(late.now!.partKm).toBeCloseTo(1, 0);
  });

  it("only announces a section where no average may be shown", () => {
    const notice = [{ ...rows[0]!, notice: true }];
    const meter = new SectionMeter();
    const done: unknown[] = [];
    for (let s = 0; s < 400; s++) {
      const result = meter.observe({ alongKm: 9 + s / 30, onRoad: true, atMs: s * 1000, road: "r" }, notice);
      if (result) done.push(result);
      if (s === 200) expect(meter.now).toMatchObject({ notice: true, avgKmh: null });
    }
    expect(done).toEqual([]);
  });

  it("keeps the time through a stop beside the road, and forgets the section after a long one", () => {
    const meter = new SectionMeter();
    const clock = { ms: 0 };
    drive(meter, clock, 9, 14, 120);
    meter.observe({ alongKm: 14, onRoad: false, atMs: clock.ms, road: "r" }, rows);
    expect(meter.now).not.toBeNull();
    meter.observe({ alongKm: 14, onRoad: false, atMs: clock.ms + 61_000, road: "r" }, rows);
    expect(meter.now).toBeNull();
    // Back after five minutes: the cameras counted them too.
    clock.ms += 300_000;
    const [done] = drive(meter, clock, 14, 20.1, 120);
    expect(done).toMatchObject({ id: "a" });
    expect(done!.partial).toBeUndefined();
    expect(done!.avgKmh).toBeLessThan(65);
    const gone = new SectionMeter();
    drive(gone, { ms: 0 }, 9, 14, 120);
    gone.observe({ alongKm: 14, onRoad: false, atMs: 1e7, road: "r" }, rows);
    gone.observe({ alongKm: 14, onRoad: false, atMs: 1e7 + 21 * 60_000, road: "r" }, rows);
    gone.observe({ alongKm: 14, onRoad: true, atMs: 1e7 + 21 * 60_000 + 1000, road: "r" }, rows);
    expect(gone.now).toMatchObject({ partKm: 0 });
  });

  it("goes on with the section on a new road that still passes the second camera", () => {
    const other = new SectionMeter();
    drive(other, { ms: 0 }, 9, 14, 120);
    other.observe({ alongKm: 1, onRoad: true, atMs: 160_000, road: "new" }, [], (section) => ({
      ...section,
      fromKm: -3,
      toKm: 7,
    }));
    expect(other.now).toMatchObject({ id: "a", partKm: null, leftKm: 6 });
    other.observe({ alongKm: 1, onRoad: true, atMs: 170_000, road: "newer" }, []);
    expect(other.now).toBeNull();
  });

  it("finds the second camera on the new road", () => {
    const line: Array<[number, number]> = [[24, 42], [24.1, 42]];
    const km = 0.1 * 111.32 * Math.cos((42 * Math.PI) / 180);
    const section = { id: "a", name: null, limit: 140, fromKm: 10, toKm: 20, to: [24.05, 42] as const };
    const moved = sectionOnNewRoad(section, line, km)!;
    expect(moved.toKm).toBeCloseTo(km / 2, 1);
    expect(moved.toKm - moved.fromKm).toBeCloseTo(10, 5);
    expect(sectionOnNewRoad({ ...section, to: [24.05, 42.1] as const }, line, km)).toBeNull();
  });
});

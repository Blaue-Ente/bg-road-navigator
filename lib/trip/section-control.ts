import { routeTrack } from "@/lib/trip/route-track";

/**
 * Average-speed control: two cameras, and the mean speed between them. The
 * sections come from `lib/data/speed-sections.json` as two points each; here
 * they are found on the planned road and the driver's own average is worked
 * out between them. Pure.
 */

/** As written by scripts/speed-cameras/build.py. */
export interface SpeedSection {
  id: string;
  from: readonly [number, number];
  to: readonly [number, number];
  /** Posted limit for a car, when known. */
  limit: number | null;
  /** Official or mapped length, when known. */
  km: number | null;
  name: string | null;
  /** Only announce it, measure nothing. */
  notice?: boolean;
}

export interface RoadSection {
  id: string;
  name: string | null;
  limit: number | null;
  fromKm: number;
  toKm: number;
  notice?: boolean;
  /** Where the second camera stands, to find it again on a new road. */
  to?: readonly [number, number];
}

/** A camera stands over or beside the road; mapping and lines are a little off. */
const REACH_KM = 0.08;
/** The road between two cameras cannot be much longer than its official length. */
const LENGTH_SHARE = 0.12;
const LENGTH_SLACK_KM = 0.6;
/** Without an official length: a road this much longer than the bird's flight is another one. */
const DETOUR = 1.7;
/** A control over a shorter stretch cannot be measured from positions. */
const MIN_KM = 0.4;

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG = 111.32;

type Line = ReadonlyArray<readonly [number, number]>;

/** Every road kilometre at which the line passes the point. */
function passes(line: Line, cumKm: Float64Array, scale: number, at: readonly [number, number]): number[] {
  const kx = Math.cos((at[1] * Math.PI) / 180) * KM_PER_DEG_LNG;
  const out: number[] = [];
  let best: { d2: number; km: number } | null = null;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i]!;
    const b = line[i + 1]!;
    const ax = (a[0] - at[0]) * kx;
    const ay = (a[1] - at[1]) * KM_PER_DEG_LAT;
    const dx = (b[0] - a[0]) * kx;
    const dy = (b[1] - a[1]) * KM_PER_DEG_LAT;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
    const d2 = (ax + dx * t) ** 2 + (ay + dy * t) ** 2;
    if (d2 > REACH_KM * REACH_KM) {
      if (best) out.push(best.km);
      best = null;
    } else if (!best || d2 < best.d2) {
      best = { d2, km: (cumKm[i]! + (cumKm[i + 1]! - cumKm[i]!) * t) * scale };
    }
  }
  if (best) out.push(best.km);
  return out;
}

/** The controlled sections the planned road drives through, in driving order. */
export function sectionsOnRoad(line: Line, roadKm: number, sections: readonly SpeedSection[]): RoadSection[] {
  if (line.length < 2 || sections.length === 0) return [];
  const track = routeTrack(line, roadKm);
  let [w, s, e, n] = [180, 90, -180, -90];
  for (const [lng, lat] of line) {
    if (lng < w) w = lng;
    if (lng > e) e = lng;
    if (lat < s) s = lat;
    if (lat > n) n = lat;
  }
  const inside = ([lng, lat]: readonly [number, number]) =>
    lng >= w - 0.01 && lng <= e + 0.01 && lat >= s - 0.01 && lat <= n + 0.01;

  const found: RoadSection[] = [];
  for (const section of sections) {
    if (!inside(section.from) || !inside(section.to)) continue;
    const starts = passes(line, track.cumKm, track.scale, section.from);
    if (starts.length === 0) continue;
    const ends = passes(line, track.cumKm, track.scale, section.to);
    const kx = Math.cos((section.from[1] * Math.PI) / 180) * KM_PER_DEG_LNG;
    const flight = Math.hypot(
      (section.to[0] - section.from[0]) * kx,
      (section.to[1] - section.from[1]) * KM_PER_DEG_LAT
    );
    for (const fromKm of starts) {
      const toKm = ends.find((km) => km > fromKm);
      if (toKm == null) continue;
      const km = toKm - fromKm;
      const same = section.km
        ? Math.abs(km - section.km) <= section.km * LENGTH_SHARE + LENGTH_SLACK_KM
        : km <= flight * DETOUR + LENGTH_SLACK_KM;
      if (km < MIN_KM || !same) continue;
      found.push({ id: section.id, name: section.name, limit: section.limit, fromKm, toKm, notice: section.notice, to: section.to });
    }
  }
  found.sort((a, b) => a.fromKm - b.fromKm || a.toKm - b.toKm);
  // The same control mapped twice: keep one.
  return found.filter(
    (row, i) =>
      !found
        .slice(0, i)
        .some((other) => Math.abs(other.fromKm - row.fromKm) < 0.3 && Math.abs(other.toKm - row.toKm) < 0.3)
  );
}

/**
 * The section being driven, on a road made anew inside it (a petrol station
 * beside the motorway is enough for one): what is behind stays behind. Null
 * when the new road does not lead past its second camera.
 */
export function sectionOnNewRoad(section: RoadSection, line: Line, roadKm: number): RoadSection | null {
  if (!section.to || line.length < 2) return null;
  const track = routeTrack(line, roadKm);
  const toKm = passes(line, track.cumKm, track.scale, section.to)[0];
  const km = section.toKm - section.fromKm;
  if (toKm == null || toKm > km * (1 + LENGTH_SHARE) + LENGTH_SLACK_KM) return null;
  return { ...section, fromKm: toKm - km, toKm };
}

export interface SectionResult {
  id: string;
  name: string | null;
  limit: number | null;
  km: number;
  avgKmh: number;
  endedAtMs: number;
  /** Only this last part of the section was measured, `km` long. */
  partial?: boolean;
}

export interface SectionNow {
  id: string;
  name: string | null;
  limit: number | null;
  /** Null until enough is driven. */
  avgKmh: number | null;
  /** The first camera was passed unseen: the average since then, over this distance. */
  partKm: number | null;
  leftKm: number;
  notice?: boolean;
}

export interface SectionFix {
  /** Road kilometre on the planned road; ignored when off it. */
  alongKm: number;
  onRoad: boolean;
  atMs: number;
  /** Which road the kilometres belong to: a new one starts them afresh. */
  road: string;
}

/** Between two positions further apart than this the moment of passing is a guess. */
const PASS_GAP_MS = 12_000;
/** The first seconds after a camera give no meaningful average. */
const FIRST_MS = 8_000;
/** Off the road for longer than this: nothing is shown, but the time runs on, as it does at the cameras. */
const HIDE_MS = 60_000;
/** Off the road for longer than this: the section was left. */
const AWAY_MS = 20 * 60_000;
/** A jump back on the road by more than this is another road, not GPS noise. */
const BACK_KM = 0.3;

interface Entry {
  section: RoadSection;
  /** Measured from this kilometre and moment; the first camera when it was seen. */
  km: number;
  atMs: number;
  whole: boolean;
}

/**
 * Follows one trip through its sections. The entry time stays valid through a
 * hole in the positions. When the first camera was passed in a long hole, the
 * average is that of the part seen since, and is named so.
 */
export class SectionMeter {
  private entry: Entry | null = null;
  private last: SectionFix | null = null;
  private awaySinceMs: number | null = null;
  now: SectionNow | null = null;

  /** `sections` of the current road. Returns a section just finished. */
  observe(
    fix: SectionFix,
    sections: readonly RoadSection[],
    onNewRoad: (section: RoadSection) => RoadSection | null = () => null
  ): SectionResult | null {
    if (this.last && fix.atMs <= this.last.atMs) return null;
    if (!fix.onRoad) {
      this.awaySinceMs ??= fix.atMs;
      if (fix.atMs - this.awaySinceMs > AWAY_MS) this.clear();
      else if (fix.atMs - this.awaySinceMs > HIDE_MS) this.now = null;
      return null;
    }
    this.awaySinceMs = null;
    if (this.last && this.last.road !== fix.road) {
      const moved = this.entry && onNewRoad(this.entry.section);
      if (this.entry && moved) {
        const shift = moved.toKm - this.entry.section.toKm;
        this.entry = { ...this.entry, section: moved, km: this.entry.km + shift };
      } else this.clear();
      this.last = null;
    }
    const before = this.last;
    this.last = fix;

    let done: SectionResult | null = null;
    if (this.entry && fix.alongKm >= this.entry.section.toKm) {
      const { section, atMs, whole } = this.entry;
      const endedAtMs = passedAt(before, fix, section.toKm);
      const km = section.toKm - this.entry.km;
      if (!section.notice && endedAtMs != null && endedAtMs - atMs >= FIRST_MS && km >= MIN_KM) {
        done = {
          id: section.id,
          name: section.name,
          limit: section.limit,
          km: Math.round(km * 10) / 10,
          avgKmh: Math.round((km / (endedAtMs - atMs)) * 3_600_000),
          endedAtMs,
          ...(whole ? null : { partial: true }),
        };
      }
      this.entry = null;
    } else if (this.entry && fix.alongKm < this.entry.section.fromKm - BACK_KM) {
      this.entry = null;
    }

    if (!this.entry) {
      const inside = sections.find((row) => row.fromKm <= fix.alongKm && fix.alongKm < row.toKm);
      if (inside) {
        const passed = passedAt(before, fix, inside.fromKm);
        this.entry =
          passed != null
            ? { section: inside, km: inside.fromKm, atMs: passed, whole: true }
            : { section: inside, km: fix.alongKm, atMs: fix.atMs, whole: false };
      }
    }

    this.now = this.entry ? nowIn(this.entry, fix) : null;
    return done;
  }

  clear(): void {
    this.entry = null;
    this.now = null;
  }
}

/** When a kilometre was passed, from the positions before and after it. */
function passedAt(before: SectionFix | null, after: SectionFix, km: number): number | null {
  if (!before || before.alongKm > km || after.alongKm < km) return null;
  if (after.atMs - before.atMs > PASS_GAP_MS) return null;
  const step = after.alongKm - before.alongKm;
  const share = step > 0 ? (km - before.alongKm) / step : 1;
  return before.atMs + (after.atMs - before.atMs) * share;
}

function nowIn(entry: Entry, fix: SectionFix): SectionNow {
  const { section } = entry;
  const elapsed = fix.atMs - entry.atMs;
  const drivenKm = Math.max(0, fix.alongKm - entry.km);
  return {
    id: section.id,
    name: section.name,
    limit: section.limit,
    avgKmh:
      !section.notice && elapsed >= FIRST_MS
        ? Math.round((drivenKm / elapsed) * 3_600_000)
        : null,
    partKm: entry.whole ? null : drivenKm,
    leftKm: Math.max(0, section.toKm - fix.alongKm),
    notice: section.notice,
  };
}

/** A section that begins within this distance is told ahead: under a minute on a motorway. */
export const SECTION_AHEAD_KM = 2;

export function sectionAhead(sections: readonly RoadSection[], alongKm: number): RoadSection | null {
  return (
    sections.find((row) => row.fromKm > alongKm && row.fromKm - alongKm <= SECTION_AHEAD_KM) ?? null
  );
}

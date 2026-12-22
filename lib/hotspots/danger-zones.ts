import type { AlertKind, AlertTarget } from "@/lib/hotspots/alerts";
import { routeTrack } from "@/lib/trip/route-track";

/** A stretch of the planned road where the driver should take extra care. */
export interface DangerZone {
  /** The places it is made of: a new road keeps them, its kilometres change. */
  ids: string[];
  kind: AlertKind;
  fromKm: number;
  toKm: number;
}

/** A place further from the road than this belongs to another street. */
const REACH_KM = 0.35;
/** Accident places are gathered within 400 m; an event is one point. */
const HALF_KM: Record<AlertKind, number> = { hotspot: 0.4, hazard: 0.3 };
/** Closer together than this, two stretches are one: no going on and off. */
const JOIN_KM = 0.5;

const KM_PER_DEG_LAT = 110.574;
const KM_PER_DEG_LNG = 111.32;

/**
 * The dangerous stretches of a road in driving order. A road that passes a
 * place twice (there and back) has it twice.
 */
export function dangerZones(input: {
  line: ReadonlyArray<readonly [number, number]>;
  roadKm: number;
  targets: AlertTarget[];
}): DangerZone[] {
  const { line, targets } = input;
  if (line.length < 2 || targets.length === 0) return [];
  const track = routeTrack(line, input.roadKm);
  const zones: DangerZone[] = [];

  for (const target of targets) {
    const kx = Math.cos((target.lat * Math.PI) / 180) * KM_PER_DEG_LNG;
    const reach2 = REACH_KM * REACH_KM;
    let best: { d2: number; km: number } | null = null;
    const close = () => {
      if (!best) return;
      const half = HALF_KM[target.kind];
      zones.push({
        ids: [target.id],
        kind: target.kind,
        fromKm: Math.max(0, best.km - half),
        toKm: Math.min(track.roadKm, best.km + half),
      });
      best = null;
    };
    for (let i = 0; i < line.length - 1; i++) {
      const a = line[i]!;
      const b = line[i + 1]!;
      const ax = (a[0] - target.lng) * kx;
      const ay = (a[1] - target.lat) * KM_PER_DEG_LAT;
      const dx = (b[0] - a[0]) * kx;
      const dy = (b[1] - a[1]) * KM_PER_DEG_LAT;
      const len2 = dx * dx + dy * dy;
      const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len2));
      const px = ax + dx * t;
      const py = ay + dy * t;
      const d2 = px * px + py * py;
      if (d2 > reach2) {
        close();
        continue;
      }
      // At the very start of the road with the place behind the car.
      if (i === 0 && t === 0 && ax * dx + ay * dy > 0) continue;
      if (!best || d2 < best.d2) {
        const from = track.cumKm[i]!;
        best = { d2, km: (from + (track.cumKm[i + 1]! - from) * t) * track.scale };
      }
    }
    close();
  }

  zones.sort((a, b) => a.fromKm - b.fromKm);
  const joined: DangerZone[] = [];
  for (const zone of zones) {
    const last = joined.at(-1);
    if (last && zone.fromKm - last.toKm <= JOIN_KM) {
      last.toKm = Math.max(last.toKm, zone.toKm);
      last.ids.push(...zone.ids.filter((id) => !last.ids.includes(id)));
      if (zone.kind === "hazard") last.kind = "hazard";
    } else {
      joined.push({ ...zone, ids: [...zone.ids] });
    }
  }
  return joined;
}

export interface DangerNow {
  zone: DangerZone;
  inside: boolean;
  /** Metres to its beginning; 0 inside. */
  distanceM: number;
}

/** The stretch the driver is in, else the next one within `aheadM`. */
export function dangerAt(
  zones: DangerZone[],
  alongKm: number,
  aheadM: number
): DangerNow | null {
  for (const zone of zones) {
    if (zone.toKm < alongKm) continue;
    if (zone.fromKm <= alongKm) return { zone, inside: true, distanceM: 0 };
    const distanceM = Math.round((zone.fromKm - alongKm) * 1000);
    return distanceM <= aheadM ? { zone, inside: false, distanceM } : null;
  }
  return null;
}

/** After this long the same place is announced again (the way back). */
const AGAIN_MS = 10 * 60_000;

/**
 * Whether to warn now, and the memory to keep: every place of the stretch is
 * marked as told, and stays so while the driver is in it.
 */
export function announceDanger(
  now: DangerNow | null,
  told: Readonly<Record<string, number>>,
  atMs: number
): { warn: boolean; told: Record<string, number> } {
  if (!now) return { warn: false, told: { ...told } };
  const known = now.zone.ids.some((id) => told[id] != null && atMs - told[id] < AGAIN_MS);
  const next = { ...told };
  for (const id of now.zone.ids) next[id] = atMs;
  return { warn: !known, told: next };
}

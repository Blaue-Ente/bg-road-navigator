import type { CountryRange } from "@/lib/costs/country-km";
import {
  ruleAppliesOn,
  TRUCK_BAN_RULES,
  type BanRule,
} from "@/lib/truck/driving-bans";

/** A stretch the lorry is moving: from where and when, to where and when. */
export interface MovingLeg {
  fromKm: number;
  toKm: number;
  startMs: number;
  endMs: number;
}

export interface BanHit {
  country: string;
  type: BanRule["type"];
  /** When the planned driving in that country overlaps the ban. */
  from: string;
  to: string;
}

interface LocalDate {
  year: number;
  month: number;
  day: number;
  weekday: number;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function localParts(ms: number, timeZone: string): LocalDate & { minutes: number } {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "0";
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    weekday: WEEKDAYS.indexOf(get("weekday")),
    minutes: Number(get("hour")) * 60 + Number(get("minute")),
  };
}

/** The instant of local `minutes` after midnight of a local date (minutes may pass 1440). */
export function zonedInstant(
  date: { year: number; month: number; day: number },
  minutes: number,
  timeZone: string
): number {
  const naive = Date.UTC(date.year, date.month - 1, date.day, 0, minutes);
  let guess = naive;
  for (let i = 0; i < 2; i++) {
    const local = localParts(guess, timeZone);
    const localAsUtc = Date.UTC(local.year, local.month - 1, local.day, 0, local.minutes);
    guess = naive - (localAsUtc - guess);
  }
  return guess;
}

/** Every local date that the interval touches, plus the day before it. */
function datesAround(startMs: number, endMs: number, timeZone: string): LocalDate[] {
  const out: LocalDate[] = [];
  const first = localParts(startMs - 86_400_000, timeZone);
  let cursor = Date.UTC(first.year, first.month - 1, first.day);
  const last = localParts(endMs, timeZone);
  const lastKey = Date.UTC(last.year, last.month - 1, last.day);
  while (cursor <= lastKey) {
    const at = new Date(cursor);
    out.push({
      year: at.getUTCFullYear(),
      month: at.getUTCMonth() + 1,
      day: at.getUTCDate(),
      weekday: at.getUTCDay(),
    });
    cursor += 86_400_000;
  }
  return out;
}

/**
 * Where the planned driving meets a lorry ban: each moving stretch is split
 * by country, and the time spent driving in a country is checked against that
 * country's weekend, holiday and night windows (in its own local time).
 * Hours spent standing at a stop never count.
 */
export function findTruckBans(input: {
  legs: MovingLeg[];
  ranges: CountryRange[];
  weightT: number;
  timeZoneFor: (country: string) => string;
}): BanHit[] {
  const hits: Array<{ country: string; type: BanRule["type"]; from: number; to: number }> = [];
  for (const leg of input.legs) {
    const spanKm = leg.toKm - leg.fromKm;
    if (spanKm <= 0 || leg.endMs <= leg.startMs) continue;
    const timeAt = (km: number) =>
      leg.startMs + ((km - leg.fromKm) / spanKm) * (leg.endMs - leg.startMs);
    for (const range of input.ranges) {
      const fromKm = Math.max(leg.fromKm, range.fromKm);
      const toKm = Math.min(leg.toKm, range.toKm);
      if (toKm <= fromKm) continue;
      const rules = (TRUCK_BAN_RULES[range.country] ?? []).filter(
        (rule) => input.weightT > rule.overT
      );
      if (rules.length === 0) continue;
      const start = timeAt(fromKm);
      const end = timeAt(toKm);
      const zone = input.timeZoneFor(range.country);
      for (const date of datesAround(start, end, zone)) {
        for (const rule of rules) {
          if (!ruleAppliesOn(range.country, rule, date)) continue;
          const banFrom = zonedInstant(date, rule.fromMin, zone);
          const banTo = zonedInstant(date, rule.toMin, zone);
          const from = Math.max(start, banFrom);
          const to = Math.min(end, banTo);
          if (to - from >= 60_000) {
            hits.push({ country: range.country, type: rule.type, from, to });
          }
        }
      }
    }
  }
  hits.sort((a, b) => a.from - b.from);
  const merged: typeof hits = [];
  for (const hit of hits) {
    const last = merged.find(
      (row) =>
        row.country === hit.country &&
        row.type === hit.type &&
        hit.from <= row.to + 60_000
    );
    if (last) last.to = Math.max(last.to, hit.to);
    else merged.push({ ...hit });
  }
  return merged.map((hit) => ({
    country: hit.country,
    type: hit.type,
    from: new Date(hit.from).toISOString(),
    to: new Date(hit.to).toISOString(),
  }));
}

/** Moving stretches from a plan's stops: depart, drive, stand, drive… arrive. */
export function legsFromPlan(plan: {
  depart_at: string;
  route: { distance_km: number; arrive_at?: string; total_min: number };
  stops: Array<{
    distance_from_start_km: number;
    eta: string;
    optional?: boolean;
    dwell_min?: number | null;
    sleep_min?: number | null;
  }>;
}): MovingLeg[] {
  const legs: MovingLeg[] = [];
  let km = 0;
  let at = Date.parse(plan.depart_at);
  const stops = plan.stops
    .filter((stop) => !stop.optional)
    .sort((a, b) => a.distance_from_start_km - b.distance_from_start_km);
  for (const stop of stops) {
    const arrive = Date.parse(stop.eta);
    if (!Number.isFinite(arrive)) continue;
    legs.push({ fromKm: km, toKm: stop.distance_from_start_km, startMs: at, endMs: arrive });
    km = stop.distance_from_start_km;
    at = arrive + ((stop.dwell_min ?? 0) + (stop.sleep_min ?? 0)) * 60_000;
  }
  const end = Date.parse(plan.route.arrive_at ?? "");
  legs.push({
    fromKm: km,
    toKm: plan.route.distance_km,
    startMs: at,
    endMs: Number.isFinite(end) ? end : Date.parse(plan.depart_at) + plan.route.total_min * 60_000,
  });
  return legs.filter((leg) => leg.toKm > leg.fromKm && leg.endMs > leg.startMs);
}

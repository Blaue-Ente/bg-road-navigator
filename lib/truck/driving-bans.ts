/**
 * Weekend, holiday and night driving bans for lorries, by country: a dated
 * snapshot, never a live calendar. Times and holiday lists change from year to
 * year and published summaries disagree (several give different hours for
 * Austria, Hungary, Slovakia and Italy), so where they disagree the wider
 * window is kept, every warning says to check the official calendar, and the
 * countries whose bans cover only some roads or seasons get a notice instead
 * of times. Exemptions (perishables, combined transport, low-noise lorries at
 * night) are not modelled.
 */
export const TRUCK_BANS_CHECKED_ON = "2026-12-21";

export type BanDay =
  | { kind: "weekday"; day: number } // 0 Sunday … 6 Saturday
  | { kind: "holiday" }
  | { kind: "holidayEve" }
  | { kind: "daily" };

export interface BanRule {
  on: BanDay;
  /** Minutes after local midnight; `toMin` may pass 1440 into the next day. */
  fromMin: number;
  toMin: number;
  /** The ban applies above this gross weight (tonnes). */
  overT: number;
  /** Only in this part of the year (MM-DD, inclusive). */
  season?: { from: string; to: string };
  type: "weekend" | "holiday" | "night" | "summer";
}

const h = (hour: number, minute = 0) => hour * 60 + minute;
const sun = { kind: "weekday", day: 0 } as const;
const sat = { kind: "weekday", day: 6 } as const;
const fri = { kind: "weekday", day: 5 } as const;
const holiday = { kind: "holiday" } as const;
const eve = { kind: "holidayEve" } as const;

export const TRUCK_BAN_RULES: Record<string, BanRule[]> = {
  DE: [
    { on: sun, fromMin: h(0), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(0), toMin: h(22), overT: 7.5, type: "holiday" },
    // Summer Saturdays on listed motorways.
    { on: sat, fromMin: h(7), toMin: h(20), overT: 7.5, season: { from: "07-01", to: "08-31" }, type: "summer" },
  ],
  AT: [
    { on: sat, fromMin: h(15), toMin: h(24), overT: 7.5, type: "weekend" },
    { on: sun, fromMin: h(0), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(0), toMin: h(22), overT: 7.5, type: "holiday" },
    // Night driving ban for lorries that are not certified low-noise.
    { on: { kind: "daily" }, fromMin: h(22), toMin: h(29), overT: 7.5, type: "night" },
  ],
  HU: [
    { on: sat, fromMin: h(22), toMin: h(24), overT: 7.5, type: "weekend" },
    { on: sun, fromMin: h(0), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: eve, fromMin: h(22), toMin: h(24), overT: 7.5, type: "holiday" },
    { on: holiday, fromMin: h(0), toMin: h(22), overT: 7.5, type: "holiday" },
  ],
  SK: [
    { on: sun, fromMin: h(0), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(0), toMin: h(22), overT: 7.5, type: "holiday" },
    { on: sat, fromMin: h(7), toMin: h(19), overT: 7.5, season: { from: "07-01", to: "08-31" }, type: "summer" },
  ],
  CZ: [
    { on: sun, fromMin: h(13), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(13), toMin: h(22), overT: 7.5, type: "holiday" },
  ],
  SI: [
    { on: sun, fromMin: h(8), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(8), toMin: h(22), overT: 7.5, type: "holiday" },
  ],
  IT: [
    { on: sun, fromMin: h(7), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: holiday, fromMin: h(7), toMin: h(22), overT: 7.5, type: "holiday" },
  ],
  PL: [
    { on: holiday, fromMin: h(8), toMin: h(22), overT: 12, type: "holiday" },
    { on: eve, fromMin: h(18), toMin: h(22), overT: 12, type: "holiday" },
    // Summer holidays: roughly the last Friday of June to the end of August.
    { on: fri, fromMin: h(18), toMin: h(22), overT: 12, season: { from: "06-26", to: "08-31" }, type: "summer" },
    { on: sat, fromMin: h(8), toMin: h(14), overT: 12, season: { from: "06-26", to: "08-31" }, type: "summer" },
    { on: sun, fromMin: h(8), toMin: h(22), overT: 12, season: { from: "06-26", to: "08-31" }, type: "summer" },
  ],
  FR: [
    { on: sat, fromMin: h(22), toMin: h(24), overT: 7.5, type: "weekend" },
    { on: sun, fromMin: h(0), toMin: h(22), overT: 7.5, type: "weekend" },
    { on: eve, fromMin: h(22), toMin: h(24), overT: 7.5, type: "holiday" },
    { on: holiday, fromMin: h(0), toMin: h(22), overT: 7.5, type: "holiday" },
  ],
  CH: [
    { on: sun, fromMin: h(0), toMin: h(24), overT: 3.5, type: "weekend" },
    { on: holiday, fromMin: h(0), toMin: h(24), overT: 3.5, type: "holiday" },
    { on: { kind: "daily" }, fromMin: h(22), toMin: h(29), overT: 3.5, type: "night" },
  ],
};

/**
 * Countries where lorries face bans only on some roads, in some seasons or
 * around some holidays (no single weekly window to plan with), and the weight
 * above which they apply.
 */
export const TRUCK_BAN_NOTICE: Record<string, number> = {
  BG: 12,
  RO: 7.5,
  HR: 7.5,
  GR: 3.5,
};

/** Western (Gregorian) Easter Sunday, as UTC midnight. */
export function westernEaster(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const hh = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - hh - k) % 7;
  const m = Math.floor((a + 11 * hh + 22 * l) / 451);
  const month = Math.floor((hh + l - 7 * m + 114) / 31);
  const day = ((hh + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

/** Orthodox Easter Sunday (Julian computus, shown in the Gregorian calendar). */
export function orthodoxEaster(year: number): Date {
  const a = year % 4;
  const b = year % 7;
  const c = year % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = Math.floor((d + e + 114) / 31);
  const day = ((d + e + 114) % 31) + 1;
  // Julian to Gregorian: 13 days in 1900-2099.
  return new Date(Date.UTC(year, month - 1, day + 13));
}

type Movable = "goodFriday" | "easterSunday" | "easterMonday" | "ascension" | "whitSunday" | "whitMonday" | "corpusChristi";
const MOVABLE_OFFSET: Record<Movable, number> = {
  goodFriday: -2,
  easterSunday: 0,
  easterMonday: 1,
  ascension: 39,
  whitSunday: 49,
  whitMonday: 50,
  corpusChristi: 60,
};

/** National public holidays (fixed MM-DD, then movable feasts), as published for 2026. */
const HOLIDAYS: Record<string, { fixed: string[]; movable: Movable[] }> = {
  DE: { fixed: ["01-01", "05-01", "10-03", "12-25", "12-26"], movable: ["goodFriday", "easterMonday", "ascension", "whitMonday"] },
  AT: { fixed: ["01-01", "01-06", "05-01", "08-15", "10-26", "11-01", "12-08", "12-25", "12-26"], movable: ["easterMonday", "ascension", "whitMonday", "corpusChristi"] },
  HU: { fixed: ["01-01", "03-15", "05-01", "08-20", "10-23", "11-01", "12-25", "12-26"], movable: ["goodFriday", "easterMonday", "whitMonday"] },
  SK: { fixed: ["01-01", "01-06", "05-01", "05-08", "07-05", "08-29", "09-01", "09-15", "11-01", "11-17", "12-24", "12-25", "12-26"], movable: ["goodFriday", "easterMonday"] },
  CZ: { fixed: ["01-01", "05-01", "05-08", "07-05", "07-06", "09-28", "10-28", "11-17", "12-24", "12-25", "12-26"], movable: ["goodFriday", "easterMonday"] },
  SI: { fixed: ["01-01", "01-02", "02-08", "04-27", "05-01", "05-02", "06-25", "08-15", "10-31", "11-01", "12-25", "12-26"], movable: ["easterSunday", "easterMonday", "whitSunday"] },
  IT: { fixed: ["01-01", "01-06", "04-25", "05-01", "06-02", "08-15", "11-01", "12-08", "12-25", "12-26"], movable: ["easterMonday"] },
  PL: { fixed: ["01-01", "01-06", "05-01", "05-03", "08-15", "11-01", "11-11", "12-24", "12-25", "12-26"], movable: ["easterSunday", "easterMonday", "whitSunday", "corpusChristi"] },
  FR: { fixed: ["01-01", "05-01", "05-08", "07-14", "08-15", "11-01", "11-11", "12-25"], movable: ["easterMonday", "ascension", "whitMonday"] },
  CH: { fixed: ["01-01", "08-01", "12-25", "12-26"], movable: ["goodFriday", "easterMonday", "ascension", "whitMonday"] },
};

const pad = (n: number) => String(n).padStart(2, "0");

/** True when the local calendar date (y, m 1-12, d) is a public holiday there. */
export function isPublicHoliday(country: string, year: number, month: number, day: number): boolean {
  const table = HOLIDAYS[country];
  if (!table) return false;
  if (table.fixed.includes(`${pad(month)}-${pad(day)}`)) return true;
  const easter = westernEaster(year);
  const target = Date.UTC(year, month - 1, day);
  return table.movable.some(
    (name) => easter.getTime() + MOVABLE_OFFSET[name] * 86_400_000 === target
  );
}

export function inSeason(
  season: { from: string; to: string } | undefined,
  month: number,
  day: number
): boolean {
  if (!season) return true;
  const key = `${pad(month)}-${pad(day)}`;
  return season.from <= season.to
    ? key >= season.from && key <= season.to
    : key >= season.from || key <= season.to;
}

/** Does `rule` apply on this local date (weekday 0 = Sunday)? */
export function ruleAppliesOn(
  country: string,
  rule: BanRule,
  date: { year: number; month: number; day: number; weekday: number }
): boolean {
  if (!inSeason(rule.season, date.month, date.day)) return false;
  switch (rule.on.kind) {
    case "daily":
      return true;
    case "weekday":
      return date.weekday === rule.on.day;
    case "holiday":
      return isPublicHoliday(country, date.year, date.month, date.day);
    case "holidayEve": {
      const next = new Date(Date.UTC(date.year, date.month - 1, date.day + 1));
      return isPublicHoliday(country, next.getUTCFullYear(), next.getUTCMonth() + 1, next.getUTCDate());
    }
  }
}

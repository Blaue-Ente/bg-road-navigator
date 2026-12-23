import { describe, expect, it } from "vitest";
import {
  parseDayStats,
  parseForecast,
  parseMultiQueues,
} from "@/lib/nakordoni/parse";
import { expectedWait, minutesFromCars, type CurrentQueue } from "@/lib/planner/wait";

describe("Nakordoni parsers and wait fallback", () => {
  it("reads a multi object keyed by ppid", () => {
    const rows = parseMultiQueues({
      ok: true,
      data: {
        id_390: {
          queue: {
            found: true,
            queue_now: 12,
            wait_min: 25,
            data_quality: "high",
            updated_at: "2026-11-14T10:00:00Z",
          },
          update_info: { age_minutes: 18, datetime: "2026-11-14T10:00:00Z" },
        },
      },
    });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      ppid: "id_390",
      waitMin: 25,
      queueNow: 12,
      ageMin: 18,
    });
  });

  it("prefers the forecast hour over day-stats and the current queue", () => {
    const eta = new Date("2026-11-14T15:10:00.000Z");
    const matrix = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 40)
    );
    const wait = expectedWait({
      eta,
      now: eta,
      forecast: [
        { at: "2026-11-14T15:00:00.000Z", hour: 15, waitMin: 12, queue: 4 },
      ],
      dayStats: {
        timeZone: "Europe/Sofia",
        matrix,
        quality: "high",
        generatedAt: null,
      },
      current: {
        waitMin: 50,
        queueNow: 20,
        quality: "high",
        observedAt: null,
        ageMin: 10,
      },
      localTypical: Array(24).fill(8),
    });
    expect(wait.source).toBe("forecast");
    expect(wait.minutes).toBe(12);
    expect(wait.attribution?.text).toBe("Data by nakordoni.eu");
  });

  it("uses the Monday hour from day-stats when there is no forecast", () => {
    const matrix = Array.from({ length: 7 }, () =>
      Array.from({ length: 24 }, () => 0)
    );
    matrix[0]![9] = 33;
    const parsed = parseDayStats({
      ok: true,
      data: {
        tz: "Europe/Sofia",
        matrix,
        data_quality: "high",
        generated_at: 1_700_000_000,
      },
    });
    const wait = expectedWait({
      eta: new Date("2026-11-16T07:30:00.000Z"),
      now: new Date("2026-11-16T07:30:00.000Z"),
      forecast: parseForecast({ ok: true, data: [] }),
      dayStats: parsed,
      current: null,
      localTypical: Array(24).fill(5),
      timeZone: "Europe/Sofia",
    });
    expect(parsed?.matrix[0]?.[9]).toBe(33);
    expect(wait.source).toBe("day_stats");
    expect(wait.metric).toBe("wait_min");
    // 33 cars, at 10 minutes each, stop at the four-hour ceiling.
    expect(wait.minutes).toBe(240);
    expect(wait.quality).toBe("high");
  });

  it("uses the local typical table for an unlicensed market and keeps the TomTom delay beside it", () => {
    const wait = expectedWait({
      eta: new Date("2026-11-15T08:00:00.000Z"),
      now: new Date("2026-11-15T08:00:00.000Z"),
      forecast: [
        { at: "2026-11-15T08:00:00.000Z", hour: 10, waitMin: 3, queue: 1 },
      ],
      dayStats: null,
      current: {
        waitMin: 40,
        queueNow: 10,
        quality: "high",
        observedAt: null,
        ageMin: 5,
      },
      localTypical: Array(24).fill(18),
      licensed: false,
      trafficDelayMin: 11,
    });
    expect(wait.source).toBe("local_typical");
    expect(wait.minutes).toBe(18);
    expect(wait.unlicensed_market).toBe(true);
    expect(wait.traffic_delay_min).toBe(11);
    expect(wait.attribution).toBeNull();
    expect(wait.label_bg).toContain("Nakordoni");
    expect(parseDayStats({ ok: false, negative: true, status: 403 })).toBeNull();
    expect(parseForecast({ ok: false, negative: true, status: 404 })).toEqual([]);
  });

  it("prefers a Hárinfó band over the local table and keeps the TomTom delay", () => {
    const wait = expectedWait({
      eta: new Date("2026-11-15T08:00:00.000Z"),
      now: new Date("2026-11-15T08:10:00.000Z"),
      forecast: [
        { at: "2026-11-15T08:00:00.000Z", hour: 10, waitMin: 3, queue: 1 },
      ],
      dayStats: null,
      current: { waitMin: 40, queueNow: 10, quality: "high", observedAt: null, ageMin: 5 },
      localTypical: Array(24).fill(50),
      licensed: false,
      trafficDelayMin: 7,
      hatarinfo: {
        minutes: 15,
        band: "under_15",
        observedAt: "2026-11-15T08:00:00.000Z",
      },
    });
    expect(wait.source).toBe("hatarinfo");
    expect(wait.minutes).toBe(15);
    expect(wait.traffic_delay_min).toBe(7);
    expect(wait.attribution?.text).toBe("Източник: Унгарска полиция (Hárinfó)");
    expect(wait.label_bg).toContain("над 15 мин");
  });

  it("falls through to the local table when Hárinfó has no reading", () => {
    const wait = expectedWait({
      eta: new Date("2026-11-15T08:00:00.000Z"),
      now: new Date("2026-11-15T08:00:00.000Z"),
      forecast: null,
      dayStats: null,
      current: null,
      localTypical: Array(24).fill(22),
      licensed: false,
      hatarinfo: null,
    });
    expect(wait.source).toBe("local_typical");
    expect(wait.minutes).toBe(22);
    expect(wait.attribution).toBeNull();
  });

  describe("only a reading under an hour old is the wait now", () => {
    const now = new Date("2026-12-23T13:00:00.000Z");
    const read = (minutesAgo: number): CurrentQueue => ({
      waitMin: 58,
      queueNow: 6,
      quality: null,
      observedAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
      ageMin: 0,
    });
    const dayStats = (quality: "high" | "low") => ({
      timeZone: "Europe/Sofia",
      matrix: Array.from({ length: 7 }, () => Array<number>(24).fill(2)),
      quality,
      generatedAt: null,
    });
    const ask = (over: Partial<Parameters<typeof expectedWait>[0]>) =>
      expectedWait({
        eta: now,
        now,
        forecast: null,
        dayStats: dayStats("high"),
        current: null,
        localTypical: Array(24).fill(25),
        ...over,
      });
    const forecast = [{ at: "2026-12-23T13:12:00.000Z", hour: null, waitMin: null, queue: 6 }];

    it("beats the forecast while it is fresh", () => {
      const wait = ask({ current: read(59), forecast });
      expect(wait.source).toBe("current");
      expect(wait.minutes).toBe(58);
      expect(wait.age_min).toBe(59);
    });

    it("gives way to the forecast at 61 minutes, and without a time", () => {
      expect(ask({ current: read(61), forecast }).source).toBe("forecast");
      expect(ask({ current: { ...read(5), observedAt: null }, forecast }).source).toBe("forecast");
      expect(ask({ current: read(61) }).source).toBe("day_stats");
    });

    it("is not stretched to an arrival hours away, only told as now", () => {
      const eta = new Date(now.getTime() + 5 * 3_600_000);
      const wait = ask({ eta, current: read(10) });
      expect(wait.source).toBe("day_stats");
      expect(wait.now_minutes).toBe(58);
      expect(wait.now_observed_at).toBe(read(10).observedAt);
      expect(ask({ eta, current: read(90) }).now_minutes).toBeNull();
    });

    it("never uses a queue Nakordoni only simulates", () => {
      const wait = ask({ current: read(1), forecast, dayStats: dayStats("low") });
      expect(wait.source).toBe("local_typical");
      expect(wait.attribution).toBeNull();
    });

    it("turns cars into minutes at the crossing's own pace", () => {
      expect(minutesFromCars(2, null)).toBe(35);
      expect(minutesFromCars(14, null)).toBe(155);
      expect(minutesFromCars(6, read(300))).toBe(58);
      expect(minutesFromCars(0, null)).toBe(15);
      expect(ask({ current: read(300), forecast }).minutes).toBe(58);
    });

    it("drops an old police reading too", () => {
      const police = (minutesAgo: number) => ({
        minutes: 40,
        band: "measured" as const,
        observedAt: read(minutesAgo).observedAt,
      });
      expect(ask({ licensed: false, hatarinfo: police(20) }).source).toBe("hatarinfo");
      expect(ask({ licensed: false, hatarinfo: police(70) }).source).toBe("local_typical");
    });
  });
});

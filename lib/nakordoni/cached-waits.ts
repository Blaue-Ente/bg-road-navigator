import { isDatabaseConfigured } from "@/lib/db";
import { nakordoniRowUsable, readNakordoniCache } from "@/lib/nakordoni/cache-store";
import { ensureLiveQueues } from "@/lib/nakordoni/live-refresh";
import { parseDayStats, parseForecast, parseObservedAt } from "@/lib/nakordoni/parse";
import type { CurrentQueue, DayStatsMatrix, ForecastPoint } from "@/lib/planner/wait";

export interface CachedWait {
  forecast: ForecastPoint[] | null;
  dayStats: DayStatsMatrix | null;
  /** The newest reading we hold, however old: `expectedWait` decides if it is current. */
  current: CurrentQueue | null;
}

/** A stored reading; older rows used the provider's own field names. */
export function asCurrent(payload: unknown): CurrentQueue | null {
  if (!payload || typeof payload !== "object") return null;
  const record = payload as Record<string, unknown>;
  const pickNum = (...keys: string[]) => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "number" && Number.isFinite(value)) return value;
    }
    return null;
  };
  const waitMin = pickNum("waitMin", "wait_min");
  const queueNow = pickNum("queueNow", "queue_now");
  if (waitMin == null && queueNow == null) return null;
  const quality = record.quality ?? record.data_quality;
  return {
    waitMin,
    queueNow,
    quality: quality === "high" || quality === "low" ? quality : null,
    observedAt: parseObservedAt(record.observedAt ?? record.updated_at),
    ageMin: null,
  };
}

/** The reading taken last, whichever call brought it. */
export function newestReading(...readings: Array<CurrentQueue | null>): CurrentQueue | null {
  const time = (row: CurrentQueue) => (row.observedAt ? Date.parse(row.observedAt) : 0);
  return readings.reduce<CurrentQueue | null>(
    (best, row) => (row && (!best || time(row) > time(best)) ? row : best),
    null
  );
}

/**
 * What we hold about each checkpoint, for the borders pages and the planner.
 * Due readings are fetched first (a short wait), so a route is not chosen on
 * old ones.
 */
export async function loadCachedWaits(
  ppids: string[],
  now: Date
): Promise<Map<string, CachedWait>> {
  const map = new Map<string, CachedWait>();
  if (ppids.length === 0 || !isDatabaseConfigured()) return map;
  await ensureLiveQueues(now);
  const keys = ppids.flatMap((ppid) => [
    `forecast:${ppid}:24`,
    `day-stats:${ppid}`,
    `live:${ppid}`,
    `border-live:${ppid}`,
  ]);
  let rows: Awaited<ReturnType<typeof readNakordoniCache>> = [];
  try {
    rows = await readNakordoniCache(keys);
  } catch {
    return map;
  }
  const usable = new Map(
    rows.filter((row) => nakordoniRowUsable(row, now)).map((row) => [row.key, row.payload])
  );
  for (const ppid of ppids) {
    const forecast = usable.get(`forecast:${ppid}:24`);
    const dayStats = usable.get(`day-stats:${ppid}`);
    map.set(ppid, {
      forecast: forecast === undefined ? null : parseForecast(forecast),
      dayStats: dayStats === undefined ? null : parseDayStats(dayStats),
      current: newestReading(
        asCurrent(usable.get(`live:${ppid}`)),
        asCurrent(usable.get(`border-live:${ppid}`))
      ),
    });
  }
  return map;
}

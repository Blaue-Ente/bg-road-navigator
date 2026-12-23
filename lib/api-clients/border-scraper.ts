/**
 * Border status — Nakordoni live queues (optional) + historical fallback
 * Supports all European crossings (BG + transit borders)
 */

import {
  getAllEuropeanCrossings,
  getCrossingsByIds,
  getCrossingsByRegion,
  getCrossingsForCorridor,
  type EuropeanBorderRegion,
} from "@/lib/constants/european-borders";
import {
  borderCrossingI18n,
  type BorderCrossing,
} from "@/lib/constants/border-crossings";
import { getNakordoniPageUrl } from "@/lib/constants/nakordoni-checkpoints";
import {
  HATARINFO_ATTRIBUTION_TEXT,
  isHatarinfoCrossingId,
  isHungarySerbiaPlannerId,
} from "@/lib/constants/border-official-links";
import { loadHatarinfo } from "@/lib/borders/hatarinfo";
import type { HatarinfoPanel } from "@/lib/borders/hatarinfo-parse";
import { withTimeout } from "@/lib/server/with-timeout";
import { loadCachedWaits, type CachedWait } from "@/lib/nakordoni/cached-waits";
import { isCrossingLicensed } from "@/lib/nakordoni/markets";
import {
  expectedWait,
  localTypicalMinutes,
} from "@/lib/planner/wait";
import { formatTemplate } from "@/lib/i18n/format-template";
import { catalog, type Locale } from "@/lib/i18n/locale";
import type { WaitSource } from "@/lib/planner/types";
import type { BorderStatus } from "@/types/border.types";

/** How long each source may take before the page answers without it. */
const SOURCE_TIMEOUT_MS = 8_000;

export interface BorderFetchOptions {
  /** Filled with the name of each source that was too slow. */
  diagnostics?: string[];
  crossingId?: string;
  region?: EuropeanBorderRegion;
  corridorId?: string;
  borderIds?: string[];
  locale?: Locale;
}

function waitToStatus(waitMinutes: number): BorderStatus["status"] {
  if (waitMinutes < 30) return "green";
  if (waitMinutes < 60) return "yellow";
  if (waitMinutes < 120) return "orange";
  return "red";
}

function resolveCrossings(options: BorderFetchOptions): BorderCrossing[] {
  if (options.crossingId) {
    return getAllEuropeanCrossings().filter((c) => c.id === options.crossingId);
  }
  if (options.borderIds?.length) {
    return getCrossingsByIds(options.borderIds);
  }
  if (options.corridorId) {
    return getCrossingsForCorridor(options.corridorId);
  }
  if (options.region && options.region !== "all") {
    return getCrossingsByRegion(options.region);
  }
  return getAllEuropeanCrossings();
}

const NAKORDONI_WAIT_SOURCES: WaitSource[] = [
  "forecast",
  "day_stats",
  "current",
];

function dataSourceFromWait(
  waitSource: WaitSource,
  licensed: boolean
): BorderStatus["data_source"] {
  if (waitSource === "hatarinfo") return "hatarinfo";
  if (licensed && NAKORDONI_WAIT_SOURCES.includes(waitSource)) return "nakordoni";
  return "estimate";
}

function buildStatus(
  crossing: BorderCrossing,
  input: {
    now: Date;
    licensed: boolean;
    cached: CachedWait | undefined;
    hatarinfoMinutes: {
      minutes: number;
      band: "under_15" | "measured";
      observedAt: string;
    } | null;
    locale: Locale;
  }
): BorderStatus {
  const wait = expectedWait({
    eta: input.now,
    now: input.now,
    locale: input.locale,
    forecast: input.licensed ? input.cached?.forecast ?? null : null,
    dayStats: input.licensed ? input.cached?.dayStats ?? null : null,
    current: input.licensed ? input.cached?.current ?? null : null,
    localTypical: crossing.typical_wait_minutes,
    licensed: input.licensed,
    hatarinfo: input.hatarinfoMinutes
      ? {
          minutes: input.hatarinfoMinutes.minutes,
          band: input.hatarinfoMinutes.band,
          observedAt: input.hatarinfoMinutes.observedAt,
        }
      : null,
  });

  const waitCars = wait.minutes;
  const fallbackTypical =
    localTypicalMinutes(crossing.typical_wait_minutes, input.now) ?? 30;

  return {
    crossing_id: crossing.id,
    name_bg: crossing.name_bg,
    name_en: crossing.name_en,
    name_i18n: {
      en: crossing.name_en,
      ...borderCrossingI18n(crossing.id),
    },
    country_pair: crossing.country_pair,
    coords: crossing.coords,
    wait_time_cars: waitCars,
    wait_time_trucks: Math.round(waitCars * 1.5),
    wait_time_buses: Math.round(waitCars * 1.2),
    avg_wait_by_hour: crossing.typical_wait_minutes,
    working_hours: crossing.working_hours,
    status: waitToStatus(waitCars || fallbackTypical),
    last_updated: wait.observed_at ?? input.now.toISOString(),
    queue_length: wait.source === "current" ? wait.queue_now ?? undefined : undefined,
    nakordoni_url: getNakordoniPageUrl(crossing.id) ?? undefined,
    nakordoni_ppid: crossing.nakordoni_ppid ?? undefined,
    data_source: dataSourceFromWait(wait.source, input.licensed),
    wait_source: wait.source,
    region: crossing.region,
    accepted_documents: crossing.accepted_documents,
    document_codes: crossing.document_codes,
    notes_bg: crossing.notes_bg,
    notes_i18n: crossing.notes,
    vehicle_types_allowed: crossing.vehicle_types_allowed,
    derived_heavy_wait: true,
  };
}

export async function fetchBorderStatus(
  options: BorderFetchOptions = {}
): Promise<BorderStatus[]> {
  const locale = options.locale ?? "bg";
  const crossings = resolveCrossings(options);
  const now = new Date();
  const ppids = [
    ...new Set(
      crossings
        .map((crossing) => crossing.nakordoni_ppid)
        .filter((ppid): ppid is string => Boolean(ppid))
    ),
  ];
  // A slow source must not hold the whole page: answer with what is at hand
  // and say which one was late (see the X-Border-Timings header with ?debug=1).
  const slow = (name: string) => () => options.diagnostics?.push(`${name} timed out`);
  const [hatarinfo, waits] = await Promise.all([
    crossings.some((crossing) => isHatarinfoCrossingId(crossing.id))
      ? withTimeout(loadHatarinfo(), SOURCE_TIMEOUT_MS, null, slow("hatarinfo"))
      : Promise.resolve(null),
    withTimeout(
      loadCachedWaits(ppids, now),
      SOURCE_TIMEOUT_MS,
      new Map<string, CachedWait>(),
      slow("waits")
    ),
  ]);
  const hatarinfoById = new Map(
    (hatarinfo?.crossings ?? [])
      .filter((crossing) => crossing.id)
      .map((crossing) => [crossing.id as string, crossing])
  );

  return crossings.map((crossing) => {
    const cached = crossing.nakordoni_ppid
      ? waits.get(crossing.nakordoni_ppid)
      : undefined;
    const licensed =
      !isHungarySerbiaPlannerId(crossing.id) &&
      isCrossingLicensed(crossing.id);
    const reading = hatarinfoById.get(crossing.id);
    const hatarinfoMinutes =
      isHatarinfoCrossingId(crossing.id) && hatarinfo
        ? hatarinfoFromPanel(reading, hatarinfo.fetchedAt)
        : null;
    const status = buildStatus(crossing, {
      now,
      licensed,
      cached,
      hatarinfoMinutes,
      locale,
    });
    if (!reading || !hatarinfo || status.data_source !== "hatarinfo") {
      return status;
    }
    return applyHatarinfoNotes(status, reading, locale);
  });
}

function hatarinfoFromPanel(
  reading: HatarinfoPanel | undefined,
  fetchedAt: string
): {
  minutes: number;
  band: "under_15" | "measured";
  observedAt: string;
} | null {
  if (!reading) return null;
  const sides = [reading.out, reading.in].filter(
    (side): side is NonNullable<typeof side> => side != null
  );
  if (sides.length === 0) return null;
  const busiest = sides.reduce((best, side) =>
    side.minutes > best.minutes ? side : best
  );
  return {
    minutes: busiest.minutes,
    band: busiest.band,
    observedAt: fetchedAt,
  };
}

function applyHatarinfoNotes(
  status: BorderStatus,
  reading: HatarinfoPanel,
  locale: Locale
): BorderStatus {
  const sides = [reading.out, reading.in].filter(
    (side): side is NonNullable<typeof side> => side != null
  );
  if (sides.length === 0) return status;
  const w = catalog(locale).planner.wait;
  const phrase = (minutes: number, band: "under_15" | "measured") =>
    band === "under_15"
      ? w.hatarinfoPhraseUnder15
      : formatTemplate(w.hatarinfoPhraseMinutes, { minutes: String(minutes) });
  const note = [
    w.hatarinfoNoteTitle,
    reading.out
      ? formatTemplate(w.hatarinfoFromHungary, {
          phrase: phrase(reading.out.minutes, reading.out.band),
        })
      : null,
    reading.in
      ? formatTemplate(w.hatarinfoToHungary, {
          phrase: phrase(reading.in.minutes, reading.in.band),
        })
      : null,
    HATARINFO_ATTRIBUTION_TEXT,
  ]
    .filter(Boolean)
    .join(" ");
  return {
    ...status,
    notes_bg: [status.notes_bg, note].filter(Boolean).join(" "),
  };
}
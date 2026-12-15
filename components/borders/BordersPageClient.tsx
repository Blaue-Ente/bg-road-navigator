"use client";

import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { borderDisplayName } from "@/lib/constants/border-crossings";
import { formatTemplate } from "@/lib/i18n/format-template";

import { Suspense, useState, useMemo } from "react";
import { Pin, PinOff } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useBorderStatus } from "@/lib/hooks/useBorderStatus";
import { BorderCard } from "@/components/borders/BorderCard";
import { BorderWaitBadge } from "@/components/borders/BorderWaitBadge";
import { formatZonedDateTimeLabel } from "@/lib/planner/border-wait-view";
import { BorderWebcam } from "@/components/borders/BorderWebcam";
import { BorderStatsChart } from "@/components/borders/BorderStatsChart";
import { BorderAlternatives } from "@/components/borders/BorderAlternatives";
import { PageHeader } from "@/components/ui/PageHeader";
import { WazeCard } from "@/components/ui/WazeCard";
import { useCommunityPins } from "@/lib/hooks/useCommunityPins";
import { formatPinAge, communityPinLabel } from "@/lib/constants/community-pins";
import { nearestBgBorderPoint } from "@/lib/geo/border-on-route";
import {
  EMPTY_BORDER_FILTER,
  countriesInList,
  filterBorders,
  neighboursOf,
  splitPinned,
  type BorderListFilter,
  type BusyFilter,
} from "@/lib/borders/list-view";
import { countryName } from "@/lib/geo/country-name";
import { useBorderPinsStore } from "@/lib/stores/border-pins.store";
import type { BorderStatus } from "@/types/border.types";
import { crossingPageIds } from "@/lib/borders/crossing-page";
import type { EuropeanBorderRegion } from "@/lib/constants/european-borders";

const CROSSING_PAGE_IDS = new Set(crossingPageIds());

type TabId = "bulgaria" | "europe" | "route";

export interface InitialBorderList {
  data: BorderStatus[];
  /** When the server read it (ms since epoch), so the client knows its age. */
  at: number;
}

export function BordersPageClient({
  initialBulgaria,
}: {
  initialBulgaria?: InitialBorderList;
}) {
  const m = useMessages();
  return (
    <Suspense
      fallback={
        <div className="px-4 py-16 text-center text-sm text-[var(--waze-text-secondary)]">{m.bordersPage.msg94b2a38a43}</div>
      }
    >
      <BorderPageContent initialBulgaria={initialBulgaria} />
    </Suspense>
  );
}

function BorderPageContent({
  initialBulgaria,
}: {
  initialBulgaria?: InitialBorderList;
}) {
  const m = useMessages();
  const locale = useLocale();
  const tabs = useMemo(
    (): { id: TabId; label: string; region: EuropeanBorderRegion }[] => [
      { id: "bulgaria", label: m.bordersPage.tabBulgaria, region: "bulgaria" },
      { id: "europe", label: m.bordersPage.tabEurope, region: "all" },
      { id: "route", label: m.bordersPage.tabOnRoute, region: "route" },
    ],
    [m]
  );
  const searchParams = useSearchParams();
  const routeMode = searchParams.get("route") === "1";
  const borderIdsParam = searchParams.get("border_ids");
  const borderIds = borderIdsParam
    ? borderIdsParam.split(",").filter(Boolean)
    : undefined;

  const [activeTab, setActiveTab] = useState<TabId>(
    routeMode || borderIds?.length ? "route" : "bulgaria"
  );

  const fetchOptions = useMemo(() => {
    if (activeTab === "route" && borderIds?.length) {
      return { borderIds, region: "route" as const, enabled: true };
    }
    if (activeTab === "route") {
      return { region: "route" as const, enabled: false };
    }
    if (activeTab === "bulgaria") {
      return {
        region: "bulgaria" as const,
        enabled: true,
        initialData: initialBulgaria?.data,
        initialDataUpdatedAt: initialBulgaria?.at,
      };
    }
    return { region: "all" as const, enabled: true };
  }, [activeTab, borderIds, initialBulgaria]);

  const {
    data: borderStatus,
    isLoading,
    error,
  } = useBorderStatus(fetchOptions);

  const queueReports = useCommunityPins({
    bbox: { west: 22, south: 41, east: 29, north: 44.5 },
  });
  const borderQueues = (queueReports.data?.pins ?? []).filter(
    (pin) => pin.category === "border_queue"
  );

  const displayedBorders = useMemo(() => {
    if (!borderStatus) return [];
    if (activeTab === "europe") {
      return borderStatus.filter((b) => b.region !== "bulgaria");
    }
    return borderStatus;
  }, [borderStatus, activeTab]);

  const pinnedIds = useBorderPinsStore((state) => state.pinned);
  const pin = useBorderPinsStore((state) => state.pin);
  const unpin = useBorderPinsStore((state) => state.unpin);
  const [filter, setFilter] = useState<BorderListFilter>(EMPTY_BORDER_FILTER);
  const [pinNote, setPinNote] = useState(false);
  const split = useMemo(
    () => splitPinned(displayedBorders, pinnedIds),
    [displayedBorders, pinnedIds]
  );
  const shownRest = useMemo(() => filterBorders(split.rest, filter), [split.rest, filter]);
  const countryChoices = useMemo(() => countriesInList(displayedBorders), [displayedBorders]);
  const neighbourChoices = useMemo(
    () => (filter.country ? neighboursOf(displayedBorders, filter.country) : []),
    [displayedBorders, filter.country]
  );
  const filterActive =
    filter.country !== null ||
    filter.neighbour !== null ||
    filter.busy !== "all" ||
    filter.sort !== "default";
  const togglePin = (id: string) => {
    if (pinnedIds.includes(id)) {
      unpin(id);
      setPinNote(false);
    } else {
      setPinNote(!pin(id));
    }
  };

  if (isLoading && fetchOptions.enabled !== false) {
    return (
      <div className="px-4 py-16 text-center text-sm text-[var(--waze-text-secondary)]">{m.bordersPage.msg94b2a38a43}</div>
    );
  }

  // The "on route" tab with no route has nothing to fetch; it shows the hint below.
  if (error || (!borderStatus && fetchOptions.enabled !== false)) {
    return (
      <div className="p-8 text-center text-sm text-[var(--waze-danger)]">{m.bordersPage.msgcfb43299fd}<button
          onClick={() => window.location.reload()}
          className="mt-4 block text-[var(--waze-accent-text)]"
        >{m.fuelPage.retry}</button>
      </div>
    );
  }

  const hasLiveData = displayedBorders.some(
    (b) => b.data_source === "nakordoni"
  );
  const hasHatarinfo = displayedBorders.some(
    (b) => b.data_source === "hatarinfo"
  );

  const renderBorder = (border: BorderStatus) => (
              <WazeCard key={border.crossing_id} className="!p-4">
                <div className="mb-2 flex justify-end">
                  <button
                    type="button"
                    aria-pressed={pinnedIds.includes(border.crossing_id)}
                    onClick={() => togglePin(border.crossing_id)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--waze-accent-text)] ring-1 ring-[var(--waze-border)]"
                  >
                    {pinnedIds.includes(border.crossing_id) ? (
                      <PinOff className="h-4 w-4" aria-hidden />
                    ) : (
                      <Pin className="h-4 w-4" aria-hidden />
                    )}
                    {pinnedIds.includes(border.crossing_id) ? m.borderPins.unpin : m.borderPins.pin}
                  </button>
                </div>
                <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 sm:flex-1">
                    <BorderCard border={border} />
                  </div>
                  <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
                    <p className="text-xs text-[var(--waze-text-muted)]">{m.home.waitNow}</p>
                    <BorderWaitBadge
                      waitMinutes={border.wait_time_cars}
                      label={m.bordersPage.msg6a2c5dc8ec}
                      caption={formatTemplate(m.borders.asOf, {
                        time: formatZonedDateTimeLabel(
                          new Date(),
                          locale,
                          "Europe/Sofia"
                        ),
                      })}
                    />
                    {border.data_source === "nakordoni" && (
                      <span className="text-xs font-medium text-[var(--waze-ok)]">{m.bordersPage.msg868089045f}</span>
                    )}
                    {border.data_source === "hatarinfo" && (
                      <span className="text-xs font-medium text-[var(--waze-text-secondary)]">{m.waitSource.hatarinfo}</span>
                    )}
                  </div>
                </div>

                <BorderAlternatives
                  border={border}
                  allBorders={borderStatus ?? []}
                />

                {CROSSING_PAGE_IDS.has(border.crossing_id) && (
                  <Link
                    href={`/borders/${border.crossing_id}`}
                    className="mt-3 inline-flex min-h-11 items-center text-sm font-medium text-[var(--waze-accent-text)] hover:underline"
                  >
                    {m.crossing.moreAbout} →
                  </Link>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4">
                  <BorderStatsChart
                    hourlyData={border.avg_wait_by_hour}
                    title={formatTemplate(m.bordersPage.borderWaitChartTitle, {
                      name: borderDisplayName(locale, {
                        crossing_id: border.crossing_id,
                        name_bg: border.name_bg,
                        name_en: border.name_en,
                        name_i18n: border.name_i18n,
                      }),
                    })}
                  />
                  <BorderWebcam
                    crossingId={border.crossing_id}
                    label={borderDisplayName(locale, {
                      crossing_id: border.crossing_id,
                      name_bg: border.name_bg,
                      name_en: border.name_en,
                      name_i18n: border.name_i18n,
                    })}
                    nakordoniUrl={border.nakordoni_url}
                  />
                </div>
              </WazeCard>
  );

  return (
    <div className="waze-page">
      <div className="mx-auto max-w-2xl">
        <PageHeader
          title={m.bordersPage.msgf071ab10f5}
          subtitle={m.bordersPage.msgdf64f77529}
        />

        <div className="mb-6 flex gap-2">
          {tabs.map((tab) => (
            <button
              type="button"
              key={tab.id}
              data-tap="borders-tab"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-11 flex-1 items-center justify-center rounded-xl py-2.5 text-sm font-medium transition ${
                activeTab === tab.id
                  ? "bg-[var(--waze-accent-muted)] text-[var(--waze-accent-text)] ring-1 ring-[var(--waze-accent)]/40"
                  : "bg-[var(--waze-surface-elevated)] text-[var(--waze-text-secondary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {activeTab === "route" && !borderIds?.length && (
          <p className="mb-4 rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface)] p-3 text-sm text-[var(--waze-warning)]">{m.bordersPage.msg7d4bda760d}</p>
        )}

        <p className="mb-6 text-xs text-[var(--waze-text-muted)]">
          {hasLiveData
            ? m.bordersPage.msgabdf29bd07
            : hasHatarinfo
              ? m.bordersPage.hRinf3cf6
              : m.bordersPage.msg37acf7bd69}
        </p>

        <WazeCard className="mb-6">
          <h2 className="text-sm font-semibold text-[var(--waze-text)]">{m.bordersPage.msg5642af6032}</h2>
          <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
            {m.bordersPage.msgf58032a3e9}
          </p>
          <Link
            href="/vignettes"
            className="mt-3 inline-flex text-sm font-medium text-[var(--waze-accent-text)] hover:underline"
          >{m.bordersPage.msg4b007ed953}</Link>
        </WazeCard>

        <WazeCard className="mb-6">
          <h2 className="text-sm font-semibold text-[var(--waze-text)]">{m.bordersPage.msg2f5d8616cd}</h2>
          {borderQueues.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--waze-text-secondary)]">
              {m.bordersPage.msgb516367234}
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {borderQueues.slice(0, 6).map((pin) => {
                const crossing = nearestBgBorderPoint(pin.coords, 25);
                return (
                  <li key={pin.id} className="text-sm text-[var(--waze-text)]">
                    <span className="font-medium">
                      {crossing
                        ? borderDisplayName(locale, {
                            id: crossing.id,
                            name_bg: crossing.name_bg,
                            name_en: crossing.name_en,
                          })
                        : communityPinLabel(pin.category, locale)}
                    </span>
                    <span className="text-[var(--waze-text-secondary)]">
                      {" "}
                      · {formatPinAge(pin.created_at, locale)}
                      {pin.description ? ` · ${pin.description}` : ""}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </WazeCard>

        {split.pinned.length > 0 && (
          <section className="mb-6" aria-labelledby="pinned-borders">
            <h2 id="pinned-borders" className="text-sm font-semibold text-[var(--waze-text)]">
              {m.borderPins.pinnedTitle}
            </h2>
            <p className="mb-2 text-xs text-[var(--waze-text-muted)]">{m.borderPins.pinnedHint}</p>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-4">{split.pinned.map(renderBorder)}</div>
          </section>
        )}
        {pinNote && (
          <p className="mb-3 text-sm text-[var(--waze-warning)]" role="status">
            {m.borderPins.max}
          </p>
        )}

        {displayedBorders.length > 0 && (
          <div className="mb-4 space-y-3 rounded-2xl bg-[var(--waze-surface-elevated)] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-medium text-[var(--waze-text-secondary)]">
                {m.borderPins.country}
                <select
                  value={filter.country ?? ""}
                  onChange={(event) =>
                    setFilter({ ...filter, country: event.target.value || null, neighbour: null })
                  }
                  className="ml-2 min-h-11 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-2 text-sm text-[var(--waze-text)]"
                >
                  <option value="">{m.borderPins.allCountries}</option>
                  {countryChoices.map((code) => (
                    <option key={code} value={code}>
                      {countryName(code, locale)}
                    </option>
                  ))}
                </select>
              </label>
              {filter.country && (
                <label className="text-xs font-medium text-[var(--waze-text-secondary)]">
                  {m.borderPins.neighbour}
                  <select
                    value={filter.neighbour ?? ""}
                    onChange={(event) =>
                      setFilter({ ...filter, neighbour: event.target.value || null })
                    }
                    className="ml-2 min-h-11 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-2 text-sm text-[var(--waze-text)]"
                  >
                    <option value="">{m.borderPins.anyNeighbour}</option>
                    {neighbourChoices.map((code) => (
                      <option key={code} value={code}>
                        {countryName(code, locale)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="text-xs font-medium text-[var(--waze-text-secondary)]">
                {m.borderPins.busy}
                <select
                  value={filter.busy}
                  onChange={(event) =>
                    setFilter({ ...filter, busy: event.target.value as BusyFilter })
                  }
                  className="ml-2 min-h-11 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-2 text-sm text-[var(--waze-text)]"
                >
                  <option value="all">{m.borderPins.busyAll}</option>
                  <option value="light">{m.borderPins.busyLight}</option>
                  <option value="medium">{m.borderPins.busyMedium}</option>
                  <option value="heavy">{m.borderPins.busyHeavy}</option>
                </select>
              </label>
              <label className="text-xs font-medium text-[var(--waze-text-secondary)]">
                {m.borderPins.sort}
                <select
                  value={filter.sort}
                  onChange={(event) =>
                    setFilter({ ...filter, sort: event.target.value as BorderListFilter["sort"] })
                  }
                  className="ml-2 min-h-11 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-2 text-sm text-[var(--waze-text)]"
                >
                  <option value="default">{m.borderPins.sortDefault}</option>
                  <option value="wait">{m.borderPins.sortWait}</option>
                </select>
              </label>
              {filterActive && (
                <button
                  type="button"
                  onClick={() => setFilter(EMPTY_BORDER_FILTER)}
                  className="min-h-11 text-sm text-[var(--waze-accent-text)] underline"
                >
                  {m.borderPins.clear}
                </button>
              )}
            </div>
          </div>
        )}

        {split.pinned.length > 0 && (
          <h2 className="mb-2 text-sm font-semibold text-[var(--waze-text)]">{m.borderPins.others}</h2>
        )}
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
          {displayedBorders.length === 0 ? (
            <p className="text-center text-sm text-[var(--waze-text-secondary)]">{m.bordersPage.msg263c0ce6e0}</p>
          ) : shownRest.length === 0 ? (
            <p className="text-center text-sm text-[var(--waze-text-secondary)]">{m.borderPins.noMatch}</p>
          ) : (
            shownRest.map(renderBorder)
          )}
        </div>

        <p className="mt-8 text-center text-xs text-[var(--waze-text-muted)]">
          {m.bordersPage.queueDataPrefix}{" "}
          <a
            href="https://nakordoni.eu/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--waze-accent-text)]"
          >{m.bordersPage.msg21d3a6bde4}</a>
          {" · "}
          <a
            href="https://www.windy.com/webcams"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--waze-accent-text)]"
          >{m.bordersPage.msg19f0cb96d3}</a>
        </p>
      </div>
    </div>
  );
}

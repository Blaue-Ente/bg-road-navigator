"use client";

import { useTripPdf } from "@/components/plan/useTripPdf";
import { useState } from "react";
import { BorderWaitBlock } from "@/components/plan/BorderWaitBlock";
import { PlanSafetyBlock } from "@/components/plan/PlanChecklist";
import { PlanRoadNotes } from "@/components/plan/PlanRoadNotes";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { borderDisplayName } from "@/lib/constants/border-crossings";
import type { Locale } from "@/lib/i18n/locale";
import { hotspotDetail } from "@/lib/hotspots/present";
import { unitsFrom } from "@/lib/i18n/units";
import type { MessageCatalog } from "@/lib/i18n";
import {
  borderWaitView,
  serbiaHungaryChoices,
} from "@/lib/planner/border-wait-view";
import {
  buildItineraryPoints,
  formatClockDuration,
  type LabeledPoint,
} from "@/lib/planner/itinerary";
import type { ChecklistItem, TripPlannerResult } from "@/lib/planner/types";
import {
  buildMapsHandoff,
  GOOGLE_MAPS_MAX_WAYPOINTS,
  GOOGLE_MAPS_MOBILE_MAX_WAYPOINTS,
  type MapsHandoffPlan,
} from "@/lib/utils/maps-handoff";
import { formatPlanInstant } from "@/lib/planner/plan-time";
import { useRouteStore } from "@/lib/stores/route.store";
import { TruckHandoffNote } from "@/components/truck/TruckHandoffNote";

export function PlanItineraryView({
  plan,
  includedIds,
  checks,
  via,
  onToggle = () => undefined,
}: {
  plan: TripPlannerResult;
  includedIds: string[];
  checks: Record<string, boolean>;
  via: LabeledPoint[];
  onToggle?: (id: string, checked: boolean) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const units = unitsFrom(m);
  const [shareNote, setShareNote] = useState<string | null>(null);
  const pdf = useTripPdf(plan, checks);
  const included = new Set(includedIds);
  const foodChosen = useRouteStore((state) => state.foodChosen);
  const chosenFood = (plan.food_spots ?? []).filter((spot) => foodChosen.includes(spot.id));
  const points = buildItineraryPoints({
    plan,
    includedStopIds: included,
    via,
    extra: chosenFood.map((spot) => ({
      label: spot.chain,
      lng: spot.coords.lng,
      lat: spot.coords.lat,
    })),
  });
  const desktop = buildMapsHandoff(points, {
    maxWaypoints: GOOGLE_MAPS_MAX_WAYPOINTS,
  });
  const mobile = buildMapsHandoff(points, {
    maxWaypoints: GOOGLE_MAPS_MOBILE_MAX_WAYPOINTS,
  });
  const stops = plan.stops.filter((stop) => included.has(stop.id));
  const items = checklistItems(plan);
  const done = items.filter((item) => checks[item.id]);
  const left = items.filter((item) => !checks[item.id]);
  const arrival = new Date(
    plan.route.arrive_at ??
      new Date(plan.depart_at).getTime() + plan.route.total_min * 60_000
  );

  const hungaryBorders = serbiaHungaryChoices(
    plan.border.alternatives,
    plan.border.chosen?.border_id ?? null
  );

  const share = async () => {
    const text = shareText(
      plan,
      stops.map((stop) => stop.place_name ?? stop.title),
      done,
      left,
      m,
      units,
      locale
    );
    try {
      if (navigator.share) {
        await navigator.share({ title: m.itinerary.title, text });
        return;
      }
      await navigator.clipboard.writeText(text);
      setShareNote(m.itinerary.copied);
    } catch {
      setShareNote(m.itinerary.shareFailed);
    }
  };

  const download = () => {
    const text = shareText(
      plan,
      stops.map((stop) => stop.place_name ?? stop.title),
      done,
      left,
      m,
      units,
      locale
    );
    const url = URL.createObjectURL(
      new Blob([text], { type: "text/plain;charset=utf-8" })
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "trip-plan.txt";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <article className="plan-print-root space-y-4">
      <header>
        <h2 className="text-xl font-semibold text-[var(--waze-text)]">
          {m.itinerary.title}
        </h2>
        <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
          {m.itinerary.lead}
        </p>
        <p className="mt-3 text-lg font-semibold text-[var(--waze-text)]">
          {plan.route.origin.label} → {plan.route.destination.label}
        </p>
        <p className="text-sm text-[var(--waze-text-secondary)]">
          {plan.route.distance_km} {m.planning.km} ·{" "}
          {formatClockDuration(plan.route.duration_min, units)}{" "}
          {m.sheet.driving.toLowerCase()} ·{" "}
          {formatClockDuration(plan.route.total_min, units)}{" "}
          {m.sheet.total.toLowerCase()} ·{" "}
          {formatPlanInstant(
            arrival.toISOString(),
            locale,
            plan.route.destination.time_zone
          )}
        </p>
      </header>

      {plan.border.chosen || hungaryBorders.length > 0 ? (
        <section aria-labelledby="itinerary-border">
          <h3
            id="itinerary-border"
            className="text-sm font-semibold text-[var(--waze-text)]"
          >
            {m.sheet.border}
          </h3>
          {plan.border.chosen ? (
            <BorderWaitBlock chosen={plan.border.chosen} />
          ) : null}
          {hungaryBorders.map((border) => (
            <BorderWaitBlock key={border.border_id} chosen={border} />
          ))}
        </section>
      ) : null}

      <section>
        <h3 className="text-sm font-semibold text-[var(--waze-text)]">
          {m.itinerary.stops}
        </h3>
        {stops.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--waze-text-muted)]">
            {m.sheet.stopsEmpty}
          </p>
        ) : (
          <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm text-[var(--waze-text)]">
            {stops.map((stop) => (
              <li key={stop.id}>
                <span className="font-medium">
                  {stop.place_name ?? stop.title}
                </span>
                <span className="text-[var(--waze-text-secondary)]">
                  {" "}
                  — {stop.kinds.map((kind) => m.kinds[kind] ?? kind).join(", ")}
                  . {stop.reason}
                </span>
                {stop.kinds.includes("fuel") &&
                  (stop.price_label_bg ? (
                    <span className="block text-[var(--waze-text-secondary)]">
                      {stop.price_label_bg}
                      {stop.price_delta_label_bg
                        ? `. ${stop.price_delta_label_bg}`
                        : ""}
                    </span>
                  ) : (
                    <span className="block text-[var(--waze-text-muted)]">
                      {m.sheet.priceUnknown}
                    </span>
                  ))}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section>
        <h3 className="text-sm font-semibold text-[var(--waze-text)]">
          {m.itinerary.checks}
        </h3>
        <CheckList
          title={m.itinerary.checks}
          items={done}
          empty={m.itinerary.none}
        />
        <CheckList
          title={m.itinerary.unchecked}
          items={left}
          empty={m.itinerary.none}
        />
      </section>

      <PlanSafetyBlock
        checklist={plan.checklist}
        checks={checks}
        onToggle={onToggle}
      />
      <PlanRoadNotes plan={plan} />

      {plan.warnings.length > 0 && (
        <ul className="space-y-1 text-sm text-[var(--waze-warning)]">
          {plan.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <div className="plan-no-print flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void pdf.run()}
          disabled={pdf.state.status === "working"}
          className="waze-btn-primary px-4 py-2 text-sm disabled:opacity-50"
        >
          {pdf.state.status === "working" ? m.pdf.preparing : m.pdf.download}
        </button>
        <button
          type="button"
          onClick={() => void share()}
          className="waze-btn-secondary px-4 py-2 text-sm"
        >
          {m.itinerary.share}
        </button>
        <button
          type="button"
          onClick={download}
          className="waze-btn-secondary px-4 py-2 text-sm"
        >
          {m.itinerary.download}
        </button>
      </div>
      {pdf.state.status === "failed" && (
        <p
          className="plan-no-print text-sm text-[var(--waze-danger)]"
          role="status"
        >
          {m.pdf.failed}
        </p>
      )}
      {pdf.state.status === "done" && (
        <p
          className="plan-no-print text-sm text-[var(--waze-text-secondary)]"
          role="status"
        >
          {pdf.state.saved === "profile"
            ? m.pdf.savedToProfile
            : pdf.state.saved === "failed"
              ? m.pdf.notSaved
              : m.pdf.notSavedSignedOut}
        </p>
      )}
      {shareNote && (
        <p
          className="plan-no-print text-sm text-[var(--waze-text-secondary)]"
          role="status"
        >
          {shareNote}
        </p>
      )}

      <section className="plan-no-print" aria-label={m.itinerary.export}>
        <h3 className="mb-2 text-sm font-semibold text-[var(--waze-text)]">
          {m.itinerary.export}
        </h3>
        <TruckHandoffNote className="mb-2" />
        <div className="flex flex-wrap gap-2 max-md:hidden">
          <HandoffLinks plan={desktop} m={m} />
        </div>
        <div className="flex flex-wrap gap-2 md:hidden">
          <HandoffLinks plan={mobile} m={m} />
        </div>
      </section>
    </article>
  );
}

function CheckList({
  title,
  items,
  empty,
}: {
  title: string;
  items: ChecklistItem[];
  empty: string;
}) {
  return (
    <div className="mt-2">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-[var(--waze-text-muted)]">
        {title}
      </h4>
      {items.length === 0 ? (
        <p className="text-sm text-[var(--waze-text-muted)]">{empty}</p>
      ) : (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[var(--waze-text)]">
          {items.map((item) => (
            <li key={item.id}>{item.title}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function HandoffLinks({
  plan,
  m,
}: {
  plan: MapsHandoffPlan;
  m: MessageCatalog;
}) {
  const several = plan.legs.length > 1;
  return (
    <>
      {plan.legs.map((leg, index) => (
        <a
          key={`google-${index}`}
          href={leg.googleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="waze-btn-secondary px-3 py-2 text-sm"
        >
          {m.itinerary.google}
          {several ? ` — ${m.itinerary.leg} ${index + 1}` : ""}
        </a>
      ))}
      {plan.legs.map((leg, index) => (
        <a
          key={`apple-${index}`}
          href={leg.appleUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="waze-btn-secondary px-3 py-2 text-sm"
        >
          {m.itinerary.apple}
          {several ? ` — ${m.itinerary.leg} ${index + 1}` : ""}
        </a>
      ))}
      {plan.wazeStops.map((stop, index) => (
        <a
          key={`waze-${index}`}
          href={stop.url}
          target="_blank"
          rel="noopener noreferrer"
          className="waze-btn-secondary px-3 py-2 text-sm"
        >
          {m.itinerary.waze}
          {stop.label ? ` — ${stop.label}` : ""}
        </a>
      ))}
    </>
  );
}

function borderShareLine(
  plan: TripPlannerResult,
  m: MessageCatalog,
  locale: Locale
): string {
  const chosen = plan.border.chosen;
  if (!chosen) return "";
  const view = borderWaitView(chosen.wait, locale);
  const name = borderDisplayName(locale, {
    crossing_id: chosen.border_id,
    name_bg: chosen.name_bg,
    name_en: chosen.name_en,
  });
  const wait = view.unlicensed
    ? `${name}: ${m.sheet.borderUnlicensed}, ${view.minutes} ${m.prefs.minutes}`
    : `${name}: ${view.minutes} ${m.prefs.minutes}`;
  if (view.trafficDelayMin == null) return wait;
  return `${wait}. ${m.sheet.borderTraffic}: ${view.trafficDelayMin} ${m.prefs.minutes}`;
}

function checklistItems(plan: TripPlannerResult): ChecklistItem[] {
  return [
    ...plan.checklist.vignettes,
    ...plan.checklist.toll_sections,
    ...plan.checklist.documents,
    ...plan.checklist.winter,
    ...plan.checklist.kit,
    ...(plan.checklist.prep ?? []),
  ];
}

function shareText(
  plan: TripPlannerResult,
  stopNames: string[],
  done: ChecklistItem[],
  left: ChecklistItem[],
  m: MessageCatalog,
  units: ReturnType<typeof unitsFrom>,
  locale: Locale
): string {
  return [
    `${m.itinerary.title}: ${plan.route.origin.label} → ${plan.route.destination.label}`,
    `${plan.route.distance_km} ${m.planning.km}, ${formatClockDuration(plan.route.duration_min, units)}, ${formatClockDuration(plan.route.total_min, units)}`,
    borderShareLine(plan, m, locale),
    stopNames.length ? `${m.itinerary.stops}: ${stopNames.join(", ")}` : "",
    done.length
      ? `${m.itinerary.checks}: ${done.map((item) => item.title).join(", ")}`
      : "",
    left.length
      ? `${m.itinerary.unchecked}: ${left.map((item) => item.title).join(", ")}`
      : "",
    ...(plan.checklist.safety ?? []).map(
      (item) => `${item.title}: ${item.detail}`
    ),
    plan.checklist.safety_closing ?? "",
    ...(plan.attention_segments ?? []).map((hotspot) => hotspotDetail(hotspot)),
  ]
    .filter(Boolean)
    .join("\n");
}

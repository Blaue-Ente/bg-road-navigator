"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Gauge, Timer } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { localeTag } from "@/lib/i18n/locale";
import { useTripSessionStore } from "@/lib/stores/trip-session.store";
import type { RoadSection } from "@/lib/trip/section-control";
import { shownLimit } from "@/lib/trip/speed-limits";

/** How long the average stays on screen after the last camera. */
export const SECTION_RESULT_MS = 20_000;

/**
 * Average-speed control: "ahead", the average so far while between the two
 * cameras, and the result after the second one. Red: above the limit. Where
 * only a notice is given there is no average. With no section, the same place
 * reminds a driver who stays over the limit; that never depends on cameras.
 * Between the cameras the edge of the screen is lit: blue, red while the
 * average is above the limit.
 */
export function TripSection({ ahead, aheadKm, truck }: { ahead: RoadSection | null; aheadKm: number; truck: boolean }) {
  const m = useMessages();
  const locale = useLocale();
  const now = useTripSessionStore((state) => state.section);
  const result = useTripSessionStore((state) => state.sectionResult);
  const overLimit = useTripSessionStore((state) => state.overLimit);
  const clearResult = useTripSessionStore((state) => state.clearSectionResult);

  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(clearResult, SECTION_RESULT_MS);
    return () => window.clearTimeout(timer);
  }, [result, clearResult]);

  const km = (value: number) =>
    `${value.toLocaleString(localeTag(locale), { maximumFractionDigits: value < 10 ? 1 : 0 })} ${m.units.km}`;
  const limitText = (limit: number | null) => {
    const shown = shownLimit(limit, truck);
    return shown == null
      ? null
      : formatTemplate(m.trip.speedLimit, { speed: String(shown), unit: m.units.kmSlashH });
  };

  let state: "result" | "now" | "ahead" | "notice" | "over";
  let title: string;
  let detail: Array<string | null>;
  let average: number | null = null;
  let part: number | null = null;
  let limit: number | null = null;
  if (result) {
    state = "result";
    title = m.trip.sectionResult;
    average = result.avgKmh;
    if (result.partial) part = result.km;
    limit = shownLimit(result.limit, truck);
    detail = [limitText(result.limit), result.partial ? null : km(result.km)];
  } else if (now?.notice) {
    state = "notice";
    title = m.trip.sectionNotice;
    detail = [limitText(now.limit), formatTemplate(m.trip.sectionLeft, { distance: km(now.leftKm) }), m.trip.keepLimit];
  } else if (now) {
    state = "now";
    title = m.trip.sectionNow;
    average = now.avgKmh;
    part = now.partKm;
    limit = shownLimit(now.limit, truck);
    detail = [limitText(now.limit), formatTemplate(m.trip.sectionLeft, { distance: km(now.leftKm) })];
  } else if (ahead) {
    state = "ahead";
    title = m.trip.sectionAhead;
    detail = [
      formatTemplate(m.trip.sectionIn, { distance: km(Math.max(0.1, aheadKm)) }),
      limitText(ahead.limit),
      ahead.notice ? m.trip.keepLimit : null,
    ];
  } else if (overLimit != null) {
    state = "over";
    title = m.trip.overLimit;
    detail = [limitText(overLimit)];
  } else {
    return null;
  }
  const over = state === "over" || (state === "notice" && overLimit != null) || (average != null && limit != null && average > limit);

  const inside = now != null;
  const nowLimit = now ? shownLimit(now.limit, truck) : null;
  const tooFast = now?.notice ? overLimit != null : now?.avgKmh != null && nowLimit != null && now.avgKmh > nowLimit;

  return (
    <>
    {inside
      ? createPortal(
          <div
            aria-hidden
            data-section-frame={tooFast ? "over" : "ok"}
            className={`pointer-events-none fixed inset-0 z-[24] border-[6px] ${
              tooFast
                ? "border-[#dc2626] shadow-[inset_0_0_36px_rgba(220,38,38,0.55)]"
                : "border-[#2563eb] shadow-[inset_0_0_36px_rgba(37,99,235,0.55)]"
            }`}
          />,
          document.body
        )
      : null}
    <div
      role="status"
      aria-live={state === "now" ? "off" : "polite"}
      data-trip-section={state}
      className={`pointer-events-auto flex min-w-0 items-center gap-3 rounded-2xl border px-3 py-2 shadow-lg md:w-72 ${
        over
          ? "border-[#b91c1c] bg-[#b91c1c] text-white"
          : "border-[var(--waze-border)] bg-[var(--waze-surface)] text-[var(--waze-text)]"
      }`}
    >
      {state === "over" ? (
        <Gauge className="h-6 w-6 shrink-0" aria-hidden />
      ) : state === "ahead" || state === "notice" ? (
        <Timer className="h-6 w-6 shrink-0" aria-hidden />
      ) : (
        <p className="shrink-0 text-center leading-none">
          <span className="block text-4xl font-bold">{average ?? "–"}</span>
          <span className="mt-0.5 block text-xs">{m.units.kmSlashH}</span>
        </p>
      )}
      <p className="min-w-0 flex-1 text-sm leading-snug">
        <span className="block font-bold">{title}</span>
        <span className="block">{detail.filter(Boolean).join(" · ")}</span>
        {part != null && average != null ? (
          <span className="block">{formatTemplate(m.trip.sectionPart, { distance: km(Math.max(0.1, part)) })}</span>
        ) : null}
      </p>
    </div>
    </>
  );
}

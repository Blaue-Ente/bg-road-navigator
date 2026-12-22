"use client";

import type { PlanSight } from "@/lib/sights/types";
import { sightsKey } from "@/lib/sights/input";
import { useRouteStore } from "@/lib/stores/route.store";

import { useCallback, useState } from "react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import type { TripGuide } from "@/lib/ai/trip-guide";
import { guideInputFromPlan } from "@/lib/ai/trip-guide-input";
import { costLineText } from "@/components/plan/CostsSection";
import { formatTemplate } from "@/lib/i18n/format-template";
import { unitsFrom } from "@/lib/i18n/units";
import { localeTag } from "@/lib/i18n/locale";
import { makeTripPdf, pdfFilename, savePdfFile } from "@/lib/pdf/make-trip-pdf";
import {
  checklistGroups,
  checklistPlanKey,
  checklistTitle,
  tripPdfInputFromPlan,
  type PlanPdfLabels,
} from "@/lib/pdf/plan-pdf";
import { formatClockDuration } from "@/lib/planner/itinerary";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useTripGuideStore } from "@/lib/stores/trip-guide.store";
import { useUserStore } from "@/lib/stores/user.store";

/** The PDF waits this long for the AI text, then makes the plain one. */
export const PDF_AI_WAIT_MS = 45_000;

export type PdfState =
  | { status: "idle" }
  | { status: "working"; stage: "text" | "file" }
  | { status: "done"; saved: "profile" | "signed-out" | "failed" }
  | { status: "failed" };

/** Asks the server for the AI's written plan. Null when it is off or fails. */
export async function fetchGuide(
  plan: TripPlannerResult,
  locale: Parameters<typeof guideInputFromPlan>[1],
  countries: string[],
  via: string[] = [],
  chosenSights: PlanSight[] = [],
  /** Give up after this long (the PDF falls back to the plain summary). */
  timeoutMs?: number
): Promise<{ guide: TripGuide | null; available: boolean }> {
  try {
    const response = await fetch("/api/ai/trip-guide", {
      method: "POST",
      signal: timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        guideInputFromPlan(plan, locale, countries, via, chosenSights, useRouteStore.getState().foodChosen)
      ),
    });
    const payload = (await response.json()) as {
      guide: TripGuide | null;
      available?: boolean;
    };
    return {
      guide: response.ok ? payload.guide : null,
      available: payload.available !== false,
    };
  } catch {
    return { guide: null, available: true };
  }
}

export function routeCountries(plan: TripPlannerResult): string[] {
  return [
    ...new Set(
      [...plan.checklist.vignettes, ...plan.checklist.toll_sections]
        .map((item) => item.country_code)
        .filter((code): code is string => Boolean(code))
    ),
  ];
}

/**
 * Makes the two-page PDF (the written plan, then the checklist as a table) and
 * keeps the checklist in the signed-in driver's profile. The AI text is asked
 * for first when it has not been yet; without it page one is a plain summary.
 */
export function useTripPdf(plan: TripPlannerResult, checks: Record<string, boolean>) {
  const m = useMessages();
  const locale = useLocale();
  const signedIn = useUserStore((state) => Boolean(state.session?.user));
  const [state, setState] = useState<PdfState>({ status: "idle" });
  const planKey = checklistPlanKey(plan);

  const run = useCallback(async () => {
    setState({ status: "working", stage: "text" });
    try {
      const store = useTripGuideStore.getState();
      const chosen = chosenSightsFor(plan);
      const guideKey = guideKeyFor(planKey, chosen);
      let guide: TripGuide | null = store.guides[guideKey] ?? null;
      if (!guide) {
        const result = await fetchGuide(
          plan,
          locale,
          routeCountries(plan),
          useRouteStore.getState().planningVia.map((point) => point.label),
          chosen,
          PDF_AI_WAIT_MS
        );
        guide = result.guide;
        if (guide) store.setGuide(guideKey, guide);
      }
      // Let the screen show the next step before the heavy, blocking part starts.
      setState({ status: "working", stage: "file" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const labels: PlanPdfLabels = {
        checklistTitle: m.pdf.checklistTitle,
        checklistHint: m.pdf.checklistHint,
        groupCharges: m.checklist.vignettesAndTolls,
        groupDocuments: m.checklist.documents,
        groupWinter: m.checklist.winter,
        groupKit: m.checklist.kit,
        groupPrep: m.checklist.prep,
        stops: m.itinerary.stops,
        border: m.sheet.border,
        weather: m.sheet.weather,
        sleepWhere: m.pdf.sleepWhere,
        sleepCheck: m.pdf.sleepCheck,
        aiFootnote: m.pdf.aiFootnote,
        plainFootnote: m.pdf.plainFootnote,
        distanceUnit: m.units.km,
        drivingWord: m.pdf.drivingWord,
        arrivalWord: m.pdf.arrivalWord,
        sights: m.sights.pdfHeading,
      };
      const units = unitsFrom(m);
      const tag = localeTag(locale);
      const bytes = await makeTripPdf(
        tripPdfInputFromPlan({
          plan,
          guide,
          checks,
          labels,
          locale: tag,
          duration: (minutes) => formatClockDuration(minutes, units),
          sights: chosen,
          costs: plan.costs
            ? {
                heading: m.costs.title,
                rows: plan.costs.lines.map((line) => ({
                  label: costLineText(line, m, locale),
                  amount: line.eur == null ? "?" : `\u2248 ${line.eur} \u20ac`,
                })),
                total: `${formatTemplate(m.costs.total, {
                  total: String(plan.costs.total_eur),
                  low: String(plan.costs.total_low),
                  high: String(plan.costs.total_high),
                })} \u00b7 ${formatTemplate(m.costs.perPerson, {
                  per: String(plan.costs.per_person_eur),
                })}`,
                note: formatTemplate(m.costs.lead, { date: plan.costs.checked_on }),
              }
            : undefined,
        })
      );
      savePdfFile(bytes, pdfFilename(plan.route.destination.label, plan.depart_at));

      let saved: "profile" | "signed-out" | "failed" = "signed-out";
      if (signedIn) {
        const response = await fetch("/api/checklists", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            plan_key: planKey,
            title: checklistTitle(plan, tag),
            destination: plan.route.destination.label,
            depart_at: plan.depart_at,
            groups: checklistGroups(plan, labels),
            checks,
            ...(plan.costs
              ? {
                  estimate: {
                    total_eur: plan.costs.total_eur,
                    total_low: plan.costs.total_low,
                    total_high: plan.costs.total_high,
                    lines: plan.costs.lines.map((line) => ({
                      id: line.id,
                      country: line.country ?? null,
                      eur: line.eur,
                    })),
                  },
                }
              : {}),
          }),
        }).catch(() => null);
        saved = response?.ok ? "profile" : "failed";
      }
      setState({ status: "done", saved });
    } catch {
      setState({ status: "failed" });
    }
  }, [plan, planKey, locale, m, checks, signedIn]);

  return { state, run, planKey };
}

/** The places the driver added for this plan, in road order. */
export function chosenSightsFor(plan: TripPlannerResult): PlanSight[] {
  const state = useRouteStore.getState();
  const sights = state.sights;
  if (!sights || sights.key !== sightsKey(plan, state.planningVia.map((point) => point.label))) {
    return [];
  }
  return sights.items
    .filter((item) => sights.chosen.includes(item.id))
    .sort((a, b) => a.along_km - b.along_km);
}

/** The AI text is kept per plan and per set of chosen places. */
export function guideKeyFor(planKey: string, chosen: PlanSight[]): string {
  const skipped = [...useRouteStore.getState().skippedIds].sort();
  return [
    planKey,
    ...(chosen.length ? [chosen.map((item) => item.id).join(",")] : []),
    // A text that sends the driver to a refused stop is not reused.
    ...(skipped.length ? [`-${skipped.join(",")}`] : []),
  ].join("|");
}

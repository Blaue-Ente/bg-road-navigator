"use client";

import { useState } from "react";
import { CircleSlash } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { unitsFrom } from "@/lib/i18n/units";
import type { MessageCatalog } from "@/lib/i18n";
import { formatClockDuration } from "@/lib/planner/itinerary";
import type { PlanStop, TripPlannerResult } from "@/lib/planner/types";
import { useRouteStore } from "@/lib/stores/route.store";
import { skipRisks, type SkipRisk } from "@/lib/trip/skip-stop";

function riskText(risk: SkipRisk, m: MessageCatalog): string {
  const units = unitsFrom(m);
  if (risk.kind === "fuel" || risk.kind === "charge") {
    const text =
      risk.kind === "fuel"
        ? risk.last
          ? m.skipStop.riskFuelLast
          : m.skipStop.riskFuel
        : risk.last
          ? m.skipStop.riskChargeLast
          : m.skipStop.riskCharge;
    return formatTemplate(text, { reach: String(risk.reachKm), next: String(risk.nextKm) });
  }
  if (risk.kind === "rest") {
    return formatTemplate(m.skipStop.riskRest, {
      drive: formatClockDuration(risk.stretchMin, units),
      every: formatClockDuration(risk.everyMin, units),
    });
  }
  if (risk.kind === "night") {
    return formatTemplate(m.skipStop.riskNight, {
      drive: formatClockDuration(risk.stretchMin, units),
    });
  }
  return m.skipStop.riskTruck;
}

/**
 * "Skip this stop": gone at once when nothing speaks against it, otherwise the
 * driver first reads what it means (fuel, rest, a night without sleep).
 */
export function SkipStopButton({
  plan,
  stop,
  alongKm = 0,
  className = "",
}: {
  plan: TripPlannerResult;
  stop: PlanStop;
  /** Road kilometres already driven, in trip mode. */
  alongKm?: number;
  className?: string;
}) {
  const m = useMessages();
  const skipStop = useRouteStore((state) => state.skipStop);
  const [asking, setAsking] = useState(false);
  const risks = asking ? skipRisks(plan, stop.id, alongKm) : [];

  if (asking && risks.length > 0) {
    return (
      <div
        role="group"
        aria-label={m.skipStop.action}
        data-skip-risk
        className={`rounded-2xl bg-[#fff7ed] p-3 text-[#7c2d12] ${className}`}
      >
        <ul className="space-y-1 text-sm leading-snug" role="alert">
          {risks.map((risk) => (
            <li key={risk.kind}>{riskText(risk, m)}</li>
          ))}
        </ul>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setAsking(false)}
            className="min-h-11 rounded-2xl bg-[#7c2d12] px-3 text-sm font-bold text-white"
          >
            {m.skipStop.keep}
          </button>
          <button
            type="button"
            onClick={() => skipStop(stop.id)}
            className="min-h-11 rounded-2xl border border-[#7c2d12] px-3 text-sm font-semibold"
          >
            {m.skipStop.anyway}
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      data-tap="skip-stop"
      onClick={() => {
        if (skipRisks(plan, stop.id, alongKm).length === 0) skipStop(stop.id);
        else setAsking(true);
      }}
      className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-2xl border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-text)] ${className}`}
    >
      <CircleSlash className="h-4 w-4" aria-hidden />
      {m.skipStop.action}
    </button>
  );
}

"use client";

import { Truck } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import { localeTag } from "@/lib/i18n/locale";
import { timeZoneForCountry } from "@/lib/geo/country-timezone";
import type { TripPlannerResult } from "@/lib/planner/types";
import { TRUCK_BANS_CHECKED_ON } from "@/lib/truck/driving-bans";

/** A truck plan's lorry and the bans its planned driving meets. */
export function TruckPlanInfo({ plan }: { plan: TripPlannerResult }) {
  const m = useMessages();
  const locale = useLocale();
  if (!plan.truck) return null;
  const truck = plan.truck;
  const bans = plan.truck_bans ?? [];
  const tag = localeTag(locale);
  const country = (code: string) => {
    try {
      return new Intl.DisplayNames([tag], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const rule = {
    weekend: m.truck.ruleWeekend,
    holiday: m.truck.ruleHoliday,
    night: m.truck.ruleNight,
    summer: m.truck.ruleSummer,
  } as const;
  const when = (iso: string, code: string) =>
    new Intl.DateTimeFormat(tag, {
      timeZone: timeZoneForCountry(code),
      weekday: "short",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(new Date(iso));

  return (
    <section
      aria-labelledby="truck-plan"
      className="space-y-2 rounded-2xl border border-dashed border-[var(--waze-border)] px-3 py-3"
      data-truck-plan
    >
      <h3
        id="truck-plan"
        className="flex items-center gap-1.5 text-base font-semibold text-[var(--waze-text)]"
      >
        <Truck className="h-4 w-4" aria-hidden />
        {m.truck.planBadge}
      </h3>
      <p className="text-sm text-[var(--waze-text-secondary)] tabular-nums">
        {m.truck.weight}: {truck.weight_t} · {m.truck.height}: {truck.height_m} ·{" "}
        {m.truck.axles}: {truck.axles}
        {truck.hazmat ? " · ADR" : ""}
      </p>
      {plan.route.routing_source !== "valhalla" ? (
        <p role="alert" className="rounded-xl bg-[#fef2f2] px-3 py-2 text-sm font-medium text-[#991b1b]">
          {m.planner.warnings.truckUnchecked}
        </p>
      ) : null}
      <h4 className="pt-1 text-sm font-semibold text-[var(--waze-text)]">{m.truck.bansTitle}</h4>
      {bans.length === 0 ? (
        <p className="text-sm text-[var(--waze-text-secondary)]">{m.truck.bansNone}</p>
      ) : (
        <ul className="space-y-1">
          {bans.map((ban) => (
            <li
              key={`${ban.country}-${ban.type}-${ban.from}`}
              className="rounded-xl bg-[#fff7ed] px-3 py-2 text-sm text-[#7c2d12]"
            >
              <span className="font-semibold">{country(ban.country)}</span> ({rule[ban.type]}):{" "}
              {when(ban.from, ban.country)} – {when(ban.to, ban.country)}
            </li>
          ))}
        </ul>
      )}
      <p className="text-xs text-[var(--waze-text-muted)]">
        {formatTemplate(m.truck.bansChecked, { date: TRUCK_BANS_CHECKED_ON })}
      </p>
    </section>
  );
}

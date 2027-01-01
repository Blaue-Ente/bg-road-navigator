"use client";

import { Globe2, MapPinned } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { countryName } from "@/lib/geo/country-name";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { TripScope, TripScopeState } from "@/lib/route/trip-scope";

/** Between countries, or inside one: the second leaves out all that only a border needs. */
export function TripScopeSwitch({
  state,
  onChange,
}: {
  state: TripScopeState;
  onChange: (scope: TripScope) => void;
}) {
  const m = useMessages();
  const locale = useLocale();
  const options = [
    { value: "abroad", label: m.scope.abroad, Icon: Globe2 },
    { value: "domestic", label: m.scope.domestic, Icon: MapPinned },
  ] as const;
  const note = state.conflict
    ? m.scope.conflict
    : state.scope === "domestic"
      ? state.country
        ? formatTemplate(m.scope.domesticIn, {
            country: countryName(state.country, locale),
          })
        : m.scope.domesticHint
      : null;
  return (
    <div>
      <div
        role="group"
        aria-label={m.scope.label}
        className="grid grid-cols-2 gap-1 rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] p-1"
      >
        {options.map(({ value, label, Icon }) => {
          const active = state.scope === value;
          return (
            <button
              key={value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(value)}
              className={`focus-ring inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-2 text-sm font-medium leading-tight transition-colors ${
                active
                  ? "bg-[var(--waze-surface)] text-[var(--waze-text)] shadow-sm ring-1 ring-[var(--waze-border)]"
                  : "text-[var(--waze-text-secondary)] hover:text-[var(--waze-text)]"
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {label}
            </button>
          );
        })}
      </div>
      <p className="mt-1.5 text-xs text-[var(--waze-text-muted)]" role="status">
        {note}
      </p>
    </div>
  );
}

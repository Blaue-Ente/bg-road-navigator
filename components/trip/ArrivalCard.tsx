"use client";

import { Flag } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { Arrival } from "@/lib/trip/arrival";

/** Takes the place of the driving cards once the trip has reached its end. */
export function ArrivalCard({
  kind,
  destination,
  duration,
  onEnd,
  onContinue,
}: {
  kind: Arrival;
  destination: string;
  /** Time since the trip was started, already written out. */
  duration: string | null;
  onEnd: () => void;
  onContinue: () => void;
}) {
  const m = useMessages();
  return (
    <div data-trip-arrival={kind}>
      <div className="flex items-center gap-3" role="status">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--waze-accent)] text-white">
          <Flag className="h-7 w-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-[var(--waze-text)]">
          <p className="text-xl font-bold leading-tight">
            {kind === "there" ? m.arrival.title : m.arrival.maybe}
          </p>
          <p className="truncate text-base">{destination}</p>
          {duration ? (
            <p className="text-sm text-[var(--waze-text-secondary)]">
              {formatTemplate(m.arrival.took, { duration })}
            </p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onEnd}
          className="min-h-12 rounded-2xl bg-[var(--waze-accent)] px-3 py-1.5 text-sm font-bold text-white"
        >
          {m.arrival.end}
        </button>
        <button
          type="button"
          onClick={onContinue}
          className="min-h-12 rounded-2xl border border-[var(--waze-border)] px-3 py-1.5 text-sm font-semibold text-[var(--waze-text)]"
        >
          {m.arrival.continue}
        </button>
      </div>
    </div>
  );
}

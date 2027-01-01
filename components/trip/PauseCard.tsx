"use client";

import { Flag, Pause, Play } from "lucide-react";
import { useMessages } from "@/components/i18n/LocaleProvider";

/** Takes the place of the driving cards while the driver has a break. */
export function PauseCard({
  since,
  arrival,
  onGoOn,
  onOpenPlan,
  onEnd,
}: {
  /** "since 12:30 · 25 min", already written out. */
  since: string;
  /** Kilometres left and the arrival when the trip goes on now. */
  arrival: string;
  onGoOn: () => void;
  onOpenPlan: () => void;
  onEnd: () => void;
}) {
  const m = useMessages();
  const secondary =
    "min-h-12 rounded-2xl border border-[var(--waze-border)] px-3 py-1.5 text-sm font-semibold text-[var(--waze-text)]";
  return (
    <div data-trip-pause>
      <div className="flex items-center gap-3">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-[var(--waze-surface-elevated)] text-[var(--waze-accent-text)]">
          <Pause className="h-7 w-7" aria-hidden />
        </span>
        <div className="min-w-0 flex-1 text-[var(--waze-text)]">
          <p className="text-xl font-bold leading-tight" role="status">
            {m.pause.title}
          </p>
          <p className="text-sm text-[var(--waze-text-secondary)]">{since}</p>
        </div>
      </div>
      <p className="mt-2 flex items-start gap-1.5 text-sm text-[var(--waze-text)]">
        <Flag className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
        <span className="min-w-0">{arrival}</span>
      </p>
      <p className="mt-1 text-xs text-[var(--waze-text-muted)]">{m.pause.hint}</p>
      <button
        type="button"
        data-trip-go-on
        onClick={onGoOn}
        className="mt-3 inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-[var(--waze-accent)] px-3 text-base font-bold text-white"
      >
        <Play className="h-5 w-5" aria-hidden />
        {m.pause.goOn}
      </button>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={onOpenPlan} className={secondary}>
          {m.trip.openPlan}
        </button>
        <button type="button" onClick={onEnd} className={secondary}>
          {m.trip.end}
        </button>
      </div>
    </div>
  );
}

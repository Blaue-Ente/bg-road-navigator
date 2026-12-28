"use client";

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { Check, Download } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { OfflineProgress } from "@/components/offline/OfflineProgress";
import { WayBackButton } from "@/components/offline/WayBackButton";
import { formatTemplate } from "@/lib/i18n/format-template";
import { estimateMb, packIdOf } from "@/lib/offline/download";
import type { TripPlannerResult } from "@/lib/planner/types";
import { useMapStyleStore } from "@/lib/stores/map-style.store";
import { useOfflineStore } from "@/lib/stores/offline.store";
import { useRouteStore } from "@/lib/stores/route.store";

/** In the plan: keeps the trip on the device, for driving without a connection. */
export function OfflineSaveCard({ plan }: { plan: TripPlannerResult }) {
  const m = useMessages();
  const locale = useLocale();
  const packs = useOfflineStore((state) => state.packs);
  const job = useOfflineStore((state) => state.job);
  const save = useOfflineStore((state) => state.save);
  const refresh = useOfflineStore((state) => state.refresh);
  const styleChoice = useMapStyleStore((state) => state.choice);
  const id = packIdOf(plan);
  const mb = useMemo(() => estimateMb(plan), [plan]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const pack = packs?.find((row) => row.id === id) ?? null;
  const mine = job?.id === id ? job : null;
  const busy = job?.state === "running";
  const start = () =>
    void save({ plan, via: useRouteStore.getState().planningVia, styleChoice, locale });

  const problem =
    mine && mine.state !== "running" ? (
      <p className="mt-2 text-sm text-[var(--waze-danger)]" role="alert">
        {mine.state === "noRoom" ? m.offline.noRoom : m.offline.failed}
      </p>
    ) : null;

  return (
    <section
      aria-labelledby="offline-save"
      data-offline-card
      className="plan-no-print rounded-2xl border border-[var(--waze-border)] bg-[var(--waze-surface)] p-4"
    >
      <h3 id="offline-save" className="text-base font-semibold text-[var(--waze-text)]">
        {m.offline.saveTitle}
      </h3>
      {mine?.state === "running" ? (
        <OfflineProgress share={mine.share} label={m.offline.saveTitle} />
      ) : pack?.state === "ready" ? (
        <>
          <p className="mt-2 flex items-start gap-2 text-sm text-[var(--waze-text)]">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--waze-accent-text)]" aria-hidden />
            {formatTemplate(m.offline.saved, {
              mb: String(Math.max(1, Math.round(pack.bytes / 1e6))),
              places: pack.places.toLocaleString(locale),
            })}
          </p>
          <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{m.offline.missing}</p>
          {problem}
          <div className="mt-3 flex flex-wrap gap-2">
            <WayBackButton
              packId={id}
              to={plan.route.origin.label}
              className="waze-btn-secondary inline-flex min-h-11 max-w-full items-center gap-2 px-4 text-sm disabled:opacity-60"
            />
            <Link href="/offline" className="waze-btn-secondary inline-flex min-h-11 items-center px-4 text-sm">
              {m.offline.manage}
            </Link>
            <button type="button" disabled={busy} onClick={start} className="waze-btn-secondary min-h-11 px-4 text-sm">
              {m.offline.update}
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-1 text-sm leading-relaxed text-[var(--waze-text-secondary)]">
            {formatTemplate(m.offline.saveBody, { mb: String(mb) })}
          </p>
          {plan.truck ? (
            <p className="mt-1 text-sm leading-relaxed text-[var(--waze-text-secondary)]">{m.offline.truck}</p>
          ) : null}
          {problem}
          <button
            type="button"
            disabled={busy}
            onClick={start}
            className="waze-btn-primary mt-3 inline-flex min-h-11 items-center gap-2 px-4 text-sm disabled:opacity-60"
          >
            <Download className="h-4 w-4 shrink-0" aria-hidden />
            {pack ? m.offline.resume : m.offline.save}
          </button>
        </>
      )}
    </section>
  );
}

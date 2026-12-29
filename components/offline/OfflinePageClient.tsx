"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Trash2 } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { KeptRoutes } from "@/components/offline/KeptRoutes";
import { OfflineCities } from "@/components/offline/OfflineCities";
import { OfflineSearch } from "@/components/offline/OfflineSearch";
import { WayBackButton } from "@/components/offline/WayBackButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { WazeCard } from "@/components/ui/WazeCard";
import { formatTemplate } from "@/lib/i18n/format-template";
import { openOfflinePlace, openOfflineTrip } from "@/lib/offline/open-trip";
import type { OfflinePack } from "@/lib/offline/db";
import { useOfflineStore } from "@/lib/stores/offline.store";

const titleOf = (pack: OfflinePack) => (pack.center ? pack.to : `${pack.from} → ${pack.to}`);

/** The trips and towns kept on this device, and the search in their places. */
export function OfflinePageClient() {
  const m = useMessages();
  const locale = useLocale();
  const packs = useOfflineStore((state) => state.packs);
  const refresh = useOfflineStore((state) => state.refresh);
  const remove = useOfflineStore((state) => state.remove);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const ready = packs?.filter((pack) => pack.state === "ready") ?? [];
  const active = ready.find((pack) => pack.id === chosen) ?? ready[0] ?? null;

  return (
    <div className="waze-page">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title={m.offline.title} subtitle={m.offline.subtitle} />
        {packs?.length === 0 ? (
          <WazeCard>
            <p className="text-sm text-[var(--waze-text-secondary)]">{m.offline.empty}</p>
          </WazeCard>
        ) : null}
        {packs?.map((pack) => (
          <WazeCard key={pack.id}>
            <h2 className="text-base font-semibold break-words text-[var(--waze-text)]">
              {titleOf(pack)}
            </h2>
            <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">
              {pack.state === "ready"
                ? formatTemplate(m.offline.saved, {
                    mb: String(Math.max(1, Math.round(pack.bytes / 1e6))),
                    places: pack.places.toLocaleString(locale),
                  })
                : m.offline.partial}
            </p>
            <p className="mt-0.5 text-sm text-[var(--waze-text-secondary)]">
              {formatTemplate(m.offline.savedOn, {
                date: new Date(pack.created_at).toLocaleDateString(locale),
              })}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => (pack.center ? openOfflinePlace(pack.center) : openOfflineTrip(pack.id))}
                className="waze-btn-primary min-h-11 px-4 text-sm"
              >
                {pack.center ? m.offlineCities.open : m.offline.openTrip}
              </button>
              {pack.center || pack.state !== "ready" ? null : (
                <WayBackButton
                  packId={pack.id}
                  to={pack.from}
                  className="waze-btn-secondary inline-flex min-h-11 max-w-full items-center gap-2 px-4 text-sm disabled:opacity-60"
                />
              )}
              <button
                type="button"
                onClick={() => {
                  if (window.confirm(formatTemplate(pack.center ? m.offlineCities.deleteConfirm : m.offline.deleteConfirm, { to: pack.to }))) {
                    void remove(pack.id);
                  }
                }}
                className="waze-btn-secondary inline-flex min-h-11 items-center gap-2 px-4 text-sm"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden />
                {m.offline.delete}
              </button>
            </div>
          </WazeCard>
        ))}
        {active ? (
          <WazeCard>
            {ready.length > 1 ? (
              <label className="mb-4 block text-sm font-medium text-[var(--waze-text-secondary)]">
                {m.offline.searchIn}
                <select
                  value={active.id}
                  onChange={(event) => setChosen(event.target.value)}
                  className="focus-ring mt-1 min-h-11 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base text-[var(--waze-text)]"
                >
                  {ready.map((pack) => (
                    <option key={pack.id} value={pack.id}>
                      {titleOf(pack)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <OfflineSearch key={active.id} pack={active} />
          </WazeCard>
        ) : null}
        <KeptRoutes />
        <WazeCard>
          <Link href="/guide" className="flex min-h-11 flex-col justify-center">
            <span className="text-base font-semibold text-[var(--waze-accent-text)]">
              {m.countryGuide.title}
            </span>
            <span className="mt-1 text-sm text-[var(--waze-text-secondary)]">
              {m.countryGuide.subtitle}
            </span>
          </Link>
        </WazeCard>
        <OfflineCities />
        {packs ? (
          <p className="px-1 text-sm leading-relaxed text-[var(--waze-text-secondary)]">
            {m.offline.missing} {m.offline.signs}
          </p>
        ) : null}
      </div>
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Trash2 } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { OfflineProgress } from "@/components/offline/OfflineProgress";
import { WazeCard } from "@/components/ui/WazeCard";
import { formatTemplate } from "@/lib/i18n/format-template";
import { unitsFrom } from "@/lib/i18n/units";
import type { KeptRoute } from "@/lib/offline/db";
import { openOfflineTrip } from "@/lib/offline/open-trip";
import { formatClockDuration } from "@/lib/planner/itinerary";
import { resolveTripPreferences } from "@/lib/planner/preferences";
import { useKeptRoutesStore } from "@/lib/stores/kept-routes.store";
import { useMapStyleStore } from "@/lib/stores/map-style.store";
import { useOfflineStore } from "@/lib/stores/offline.store";
import { useRouteStore } from "@/lib/stores/route.store";
import type { RoutePoint } from "@/types/route.types";

const toPoint = (id: string, point: { label: string; lng: number; lat: number }): RoutePoint => ({
  id: `${id}-${point.lng.toFixed(4)}-${point.lat.toFixed(4)}`,
  label: point.label,
  coords: { lng: point.lng, lat: point.lat },
  source: "geocoder",
});

/**
 * Every route made on this device, newest first: open it as it was, save it
 * for offline, or calculate it again with today's data. With `limit` a short
 * list that leads to the whole one.
 */
export function KeptRoutes({ limit }: { limit?: number }) {
  const m = useMessages();
  const locale = useLocale();
  const units = unitsFrom(m);
  const router = useRouter();
  const routes = useKeptRoutesStore((state) => state.routes);
  const refresh = useKeptRoutesStore((state) => state.refresh);
  const read = useKeptRoutesStore((state) => state.read);
  const remove = useKeptRoutesStore((state) => state.remove);
  const packs = useOfflineStore((state) => state.packs);
  const refreshPacks = useOfflineStore((state) => state.refresh);
  const job = useOfflineStore((state) => state.job);
  const save = useOfflineStore((state) => state.save);
  const styleChoice = useMapStyleStore((state) => state.choice);
  const setReplanDraft = useRouteStore((state) => state.setReplanDraft);
  const [gone, setGone] = useState<string | null>(null);
  const token = useRef(0);

  useEffect(() => {
    void refresh();
    void refreshPacks();
  }, [refresh, refreshPacks]);

  const again = async (route: KeptRoute) => {
    const record = await read(route.id);
    if (!record) {
      setGone(route.id);
      return;
    }
    const { plan, via } = record;
    token.current += 1;
    setReplanDraft({
      token: Date.now() + token.current,
      origin: toPoint("origin", plan.route.origin),
      destination: toPoint("destination", plan.route.destination),
      via: via.slice(0, 3).map((point) => toPoint("via", point)),
      preferences: resolveTripPreferences(plan.preferences),
      // A start that has passed would plan a trip in the past.
      departAt: Date.parse(plan.depart_at) > Date.now() ? plan.depart_at : null,
      fuelLevel: plan.vehicle.level,
      truck: plan.truck ?? null,
      favoriteId: null,
      favoriteName: null,
    });
    router.push("/route");
  };

  const download = async (route: KeptRoute) => {
    const record = await read(route.id);
    if (!record) {
      setGone(route.id);
      return;
    }
    await save({ ...record, styleChoice, locale });
  };

  if (!routes?.length) return null;
  const shown = limit ? routes.slice(0, limit) : routes;
  const day = (iso: string) => new Date(iso).toLocaleDateString(locale, { day: "numeric", month: "long" });

  return (
    <WazeCard>
      <h2 className="text-base font-semibold text-[var(--waze-text)]">{m.keptRoutes.title}</h2>
      <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{m.keptRoutes.body}</p>
      <ul className="mt-3 divide-y divide-[var(--waze-border)]" data-kept-routes>
        {shown.map((route) => {
          const offline = packs?.some((pack) => pack.id === route.id && pack.state === "ready") ?? false;
          const mine = job?.id === route.id ? job : null;
          return (
            <li key={route.id} className="py-3 first:pt-0 last:pb-0">
              <p className="break-words text-sm font-semibold text-[var(--waze-text)]">
                {route.from} → {route.to}
              </p>
              <p className="mt-0.5 text-sm tabular-nums text-[var(--waze-text-secondary)]">
                {day(route.depart_at)} · {Math.round(route.distance_km)} {m.units.km} ·{" "}
                {formatClockDuration(route.duration_min, units)}
                {offline ? ` · ${m.keptRoutes.offline}` : ""}
              </p>
              {mine?.state === "running" ? (
                <OfflineProgress share={mine.share} label={m.offline.saveTitle} />
              ) : (
                <>
                  {mine ? (
                    <p className="mt-2 text-sm text-[var(--waze-danger)]" role="alert">
                      {mine.state === "noRoom" ? m.offline.noRoom : m.offline.failed}
                    </p>
                  ) : null}
                  {gone === route.id ? (
                    <p className="mt-2 text-sm text-[var(--waze-danger)]" role="alert">
                      {m.keptRoutes.gone}
                    </p>
                  ) : null}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => openOfflineTrip(route.id)}
                      className="waze-btn-primary min-h-11 px-4 text-sm"
                    >
                      {m.keptRoutes.open}
                    </button>
                    {offline ? null : (
                      <button
                        type="button"
                        disabled={job?.state === "running"}
                        onClick={() => void download(route)}
                        className="waze-btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3 text-sm disabled:opacity-60"
                      >
                        <Download className="h-4 w-4 shrink-0" aria-hidden />
                        {m.keptRoutes.save}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => void again(route)}
                      className="waze-btn-secondary min-h-11 px-3 text-sm"
                    >
                      {m.keptRoutes.again}
                    </button>
                    <button
                      type="button"
                      aria-label={formatTemplate(m.keptRoutes.remove, { to: route.to })}
                      onClick={() => void remove(route.id)}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-[var(--waze-text-secondary)]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                </>
              )}
            </li>
          );
        })}
      </ul>
      {limit && routes.length > limit ? (
        <Link
          href="/offline"
          className="mt-3 inline-flex min-h-11 items-center text-sm font-semibold text-[var(--waze-accent-text)]"
        >
          {formatTemplate(m.keptRoutes.all, { count: String(routes.length) })}
        </Link>
      ) : null}
    </WazeCard>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, Download } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { OfflineProgress } from "@/components/offline/OfflineProgress";
import { CountryFlag } from "@/components/ui/CountryFlag";
import { WazeCard } from "@/components/ui/WazeCard";
import { formatTemplate } from "@/lib/i18n/format-template";
import {
  CITY_COUNTRIES,
  cityArea,
  cityName,
  cityPackId,
  loadCities,
  type CityData,
} from "@/lib/offline/cities";
import { estimateAreaMb } from "@/lib/offline/download";
import { useMapStyleStore } from "@/lib/stores/map-style.store";
import { useOfflineStore } from "@/lib/stores/offline.store";

/** Towns to download without planning a trip, by country. */
export function OfflineCities() {
  const m = useMessages();
  const locale = useLocale();
  const [data, setData] = useState<CityData | null>(null);
  const [country, setCountry] = useState<(typeof CITY_COUNTRIES)[number]>("TR");
  const packs = useOfflineStore((state) => state.packs);
  const job = useOfflineStore((state) => state.job);
  const saveCity = useOfflineStore((state) => state.saveCity);
  const styleChoice = useMapStyleStore((state) => state.choice);

  useEffect(() => {
    let off = false;
    void loadCities()
      .then((loaded) => {
        if (!off) setData(loaded);
      })
      .catch(() => undefined);
    return () => {
      off = true;
    };
  }, []);

  const names = useMemo(() => new Intl.DisplayNames([locale], { type: "region" }), [locale]);
  const rows = useMemo(
    () =>
      (data?.cities ?? [])
        .filter((city) => city.country === country)
        .map((city) => ({ city, mb: estimateAreaMb(cityArea(data!, city)) })),
    [data, country]
  );
  if (!data) return null;

  return (
    <WazeCard>
      <h2 className="text-base font-semibold text-[var(--waze-text)]">{m.offlineCities.title}</h2>
      <p className="mt-1 text-sm leading-relaxed text-[var(--waze-text-secondary)]">{m.offlineCities.body}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {CITY_COUNTRIES.map((code) => (
          <button
            key={code}
            type="button"
            aria-pressed={country === code}
            onClick={() => setCountry(code)}
            className={`inline-flex min-h-11 items-center gap-2 rounded-full border px-3.5 text-sm font-medium ${
              country === code
                ? "border-[var(--waze-accent)] bg-[var(--waze-accent)] text-white"
                : "border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] text-[var(--waze-text)]"
            }`}
          >
            <CountryFlag code={code} className="h-4 w-[1.35rem]" />
            {names.of(code)}
          </button>
        ))}
      </div>
      <ul className="mt-2 divide-y divide-[var(--waze-border)]" data-offline-cities>
        {rows.map(({ city, mb }) => {
          const id = cityPackId(city.id);
          const pack = packs?.find((row) => row.id === id);
          const mine = job?.id === id ? job : null;
          const name = cityName(city, locale);
          return (
            <li key={id} className="py-2">
              <div className="flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-sm font-medium text-[var(--waze-text)]">{name}</span>
                  <span className="block text-xs tabular-nums text-[var(--waze-text-secondary)]">
                    {pack?.state === "ready"
                      ? formatTemplate(m.offlineCities.have, { mb: String(Math.max(1, Math.round(pack.bytes / 1e6))) })
                      : formatTemplate(m.offlineCities.size, { mb: String(mb) })}
                  </span>
                </span>
                {mine?.state === "running" ? null : pack?.state === "ready" ? (
                  <Check className="h-5 w-5 shrink-0 text-[var(--waze-accent-text)]" aria-label={m.keptRoutes.offline} />
                ) : (
                  <button
                    type="button"
                    disabled={job?.state === "running"}
                    aria-label={`${pack ? m.offline.resume : m.offlineCities.download}: ${name}`}
                    onClick={() => void saveCity({ city, data, styleChoice, locale })}
                    className="waze-btn-secondary inline-flex min-h-11 shrink-0 items-center gap-1.5 px-3 text-sm disabled:opacity-60"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden />
                    {pack ? m.offline.resume : m.offlineCities.download}
                  </button>
                )}
              </div>
              {mine?.state === "running" ? <OfflineProgress share={mine.share} label={name} /> : null}
              {mine && mine.state !== "running" ? (
                <p className="mt-1 text-sm text-[var(--waze-danger)]" role="alert">
                  {mine.state === "noRoom" ? m.offline.noRoom : m.offline.failed}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </WazeCard>
  );
}

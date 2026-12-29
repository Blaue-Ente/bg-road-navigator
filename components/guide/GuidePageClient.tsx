"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, LocateFixed } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { FoodPanel } from "@/components/guide/FoodPanel";
import { MoneyPanel } from "@/components/guide/MoneyPanel";
import { PhrasesPanel } from "@/components/guide/PhrasesPanel";
import { TipsPanel } from "@/components/guide/TipsPanel";
import { PageHeader } from "@/components/ui/PageHeader";
import { WazeCard } from "@/components/ui/WazeCard";
import { countryName } from "@/lib/geo/country-name";
import { GUIDE_COUNTRIES, defaultCountry, languageOf } from "@/lib/guide/guide";
import { currencyOf } from "@/lib/guide/money";
import { formatTemplate } from "@/lib/i18n/format-template";
import { readPosition } from "@/lib/offline/position";
import { guideIsKept, keepGuideOffline } from "@/lib/offline/shell";
import { useGuideStore } from "@/lib/stores/guide.store";

type Tab = "money" | "phrases" | "food" | "tips";

const never = () => () => undefined;

/** The country the device is in; worked out here, the position goes nowhere. */
async function countryHere(): Promise<string | null> {
  const position = await readPosition();
  if (!position) return null;
  const { countryCodeAtPoint } = await import("@/lib/geo/countries-along-route");
  return countryCodeAtPoint(position.lng, position.lat);
}

/** Phrases, prices in euro, food and habits of the country the driver is in. */
export function GuidePageClient() {
  const m = useMessages();
  const g = m.countryGuide;
  const locale = useLocale();
  const chosen = useGuideStore((state) => state.country);
  const setCountry = useGuideStore((state) => state.setCountry);
  // The server knows no choice yet, so the first paint is the usual country.
  const onDevice = useSyncExternalStore(never, () => true, () => false);
  const country =
    onDevice && chosen && GUIDE_COUNTRIES.includes(chosen) ? chosen : defaultCountry(locale);
  const [tab, setTab] = useState<Tab | null>(null);
  const [here, setHere] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [noPosition, setNoPosition] = useState(false);
  const [kept, setKept] = useState<"wait" | "yes" | "no">("wait");

  const shown = tab ?? (currencyOf(country) === "EUR" ? "phrases" : "money");

  useEffect(() => {
    let gone = false;
    void (async () => {
      const done = navigator.onLine ? await keepGuideOffline() : await guideIsKept();
      if (!gone) setKept(done ? "yes" : "no");
    })();
    return () => {
      gone = true;
    };
  }, []);

  // Abroad with the location already allowed: open the right country by itself.
  // At home the last choice stays, because the driver is preparing a trip.
  useEffect(() => {
    let gone = false;
    void (async () => {
      try {
        const permission = await navigator.permissions?.query({ name: "geolocation" });
        if (permission?.state !== "granted") return;
        const code = await countryHere();
        if (gone || !code) return;
        setHere(code);
        if (GUIDE_COUNTRIES.includes(code) && languageOf(code) !== locale) setCountry(code);
      } catch {
        // Without it the driver chooses.
      }
    })();
    return () => {
      gone = true;
    };
  }, [locale, setCountry]);

  const locate = async () => {
    setLocating(true);
    setNoPosition(false);
    const code = await countryHere().catch(() => null);
    setLocating(false);
    setHere(code);
    setNoPosition(!code);
    if (code && GUIDE_COUNTRIES.includes(code)) setCountry(code);
  };

  // Country names differ between the server and browsers, and with them the order.
  const options = (onDevice ? GUIDE_COUNTRIES : [country]).map((code) => ({ code, name: countryName(code, locale) })).sort(
    (a, b) => a.name.localeCompare(b.name, locale)
  );
  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "money", label: g.tabMoney },
    { id: "phrases", label: g.tabPhrases },
    { id: "food", label: g.tabFood },
    { id: "tips", label: g.tabTips },
  ];
  const hereText = noPosition
    ? g.noPosition
    : here
      ? formatTemplate(GUIDE_COUNTRIES.includes(here) ? g.youAreIn : g.notInGuide, {
          country: countryName(here, locale),
        })
      : null;

  return (
    <div className="waze-page">
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title={g.title} subtitle={g.subtitle} />
        <WazeCard>
          <label
            htmlFor="guide-country"
            className="block text-sm font-medium text-[var(--waze-text-secondary)]"
          >
            {g.country}
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <select
              id="guide-country"
              value={country}
              onChange={(event) => setCountry(event.target.value)}
              className="focus-ring min-h-11 min-w-0 flex-[1_1_10rem] rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-base text-[var(--waze-text)]"
            >
              {options.map((option) => (
                <option key={option.code} value={option.code} suppressHydrationWarning>
                  {option.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void locate()}
              disabled={locating}
              className="waze-btn-secondary inline-flex min-h-11 items-center gap-2 px-4 text-sm disabled:opacity-60"
            >
              <LocateFixed className="h-4 w-4 shrink-0" aria-hidden />
              {locating ? g.locating : g.whereAmI}
            </button>
          </div>
          <p role="status" className="text-sm text-[var(--waze-text-secondary)] [&:not(:empty)]:mt-2">
            {hereText}
          </p>
        </WazeCard>

        <div className="grid grid-cols-4 gap-1 rounded-2xl bg-[var(--waze-surface-elevated)] p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={shown === item.id}
              onClick={() => setTab(item.id)}
              className={`min-h-11 rounded-xl px-1 text-sm font-medium break-words ${
                shown === item.id
                  ? "bg-[var(--waze-surface)] text-[var(--waze-accent-text)] shadow-sm"
                  : "text-[var(--waze-text-secondary)]"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        {shown === "money" ? <MoneyPanel key={country} country={country} /> : null}
        {shown === "phrases" ? <PhrasesPanel country={country} /> : null}
        {shown === "food" ? <FoodPanel country={country} /> : null}
        {shown === "tips" ? <TipsPanel country={country} /> : null}

        {kept === "no" ? null : (
          <p className="flex items-center gap-2 px-1 text-sm text-[var(--waze-text-secondary)]">
            {kept === "yes" ? <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden /> : null}
            {kept === "yes" ? g.offlineReady : g.offlineWait}
          </p>
        )}
      </div>
    </div>
  );
}

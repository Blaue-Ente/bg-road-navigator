"use client";

import { useEffect, useState } from "react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { WazeCard } from "@/components/ui/WazeCard";
import {
  currencyOf,
  parseAmount,
  rateFor,
  rateIsOld,
  usualAmounts,
  type SavedRates,
} from "@/lib/guide/money";
import { formatTemplate } from "@/lib/i18n/format-template";
import { useGuideStore } from "@/lib/stores/guide.store";

const FIELD =
  "focus-ring mt-1 min-h-12 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 text-lg tabular-nums text-[var(--waze-text)]";

function currencyName(currency: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "currency" }).of(currency) ?? currency;
  } catch {
    return currency;
  }
}

/** Money of the country against the euro, with the last rate the device has seen. */
export function MoneyPanel({ country }: { country: string }) {
  const m = useMessages();
  const g = m.countryGuide;
  const locale = useLocale();
  const currency = currencyOf(country);
  const saved = useGuideStore((state) => state.rates);
  const own = useGuideStore((state) => state.ownRates);
  const setRates = useGuideStore((state) => state.setRates);
  const setOwnRate = useGuideStore((state) => state.setOwnRate);
  const [typed, setTyped] = useState<{ side: "local" | "euro"; text: string }>({
    side: "local",
    text: "",
  });
  const [ownText, setOwnText] = useState<string | null>(null);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let gone = false;
    fetch("/api/fx")
      .then((response) => (response.ok ? (response.json() as Promise<SavedRates>) : null))
      .then((quote) => {
        if (!gone && quote?.rates && quote.date) {
          setRates({ date: quote.date, rates: quote.rates, dates: quote.dates });
        }
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [setRates]);

  const rate = rateFor(currency, saved, own);
  if (currency === "EUR" || !rate) {
    return (
      <WazeCard>
        <p className="text-base text-[var(--waze-text)]">{g.euroCountry}</p>
      </WazeCard>
    );
  }

  const named = `${currency} (${currencyName(currency, locale)})`;
  const show = (value: number, digits = 2) =>
    value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const amount = parseAmount(typed.text);
  const local =
    typed.side === "local" ? typed.text : amount === null ? "" : show(amount * rate.perEuro);
  const euro =
    typed.side === "euro" ? typed.text : amount === null ? "" : show(amount / rate.perEuro);
  const shownRate = show(rate.perEuro, rate.kind === "fixed" ? 5 : 2);
  const rateText =
    rate.kind === "own"
      ? formatTemplate(g.rateOwn, { rate: shownRate, currency })
      : rate.kind === "fixed"
        ? formatTemplate(g.rateFixed, { rate: shownRate, currency })
        : formatTemplate(g.rateLine, {
            rate: shownRate,
            currency,
            date: new Date(`${rate.date}T12:00:00`).toLocaleDateString(locale),
          });

  return (
    <>
      <WazeCard>
        <div className="grid gap-3 min-[430px]:grid-cols-2">
          <label className="block text-sm font-medium text-[var(--waze-text-secondary)]">
            <span suppressHydrationWarning>{formatTemplate(g.inCurrency, { currency: named })}</span>
            <input
              inputMode="decimal"
              autoComplete="off"
              value={local}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setTyped({ side: "local", text: event.target.value })}
              className={FIELD}
            />
          </label>
          <label className="block text-sm font-medium text-[var(--waze-text-secondary)]">
            {g.inEuro}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={euro}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setTyped({ side: "euro", text: event.target.value })}
              className={FIELD}
            />
          </label>
        </div>
        {typed.text.trim() && amount === null ? (
          <p role="alert" className="mt-2 text-sm text-[var(--waze-danger)]">
            {g.badAmount}
          </p>
        ) : null}
        <p suppressHydrationWarning className="mt-3 text-sm text-[var(--waze-text)]">{rateText}</p>
        {rateIsOld(rate.date, now) ? (
          <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{g.rateOld}</p>
        ) : null}
        {rate.kind === "market" ? (
          <p className="mt-1 text-sm text-[var(--waze-text-secondary)]">{g.rateNote}</p>
        ) : null}
      </WazeCard>

      <WazeCard>
        <h2 className="text-base font-semibold text-[var(--waze-text)]">{g.usual}</h2>
        <dl className="mt-2 grid grid-cols-2 gap-2">
          {usualAmounts(rate.perEuro).map((value) => (
            <div
              key={value}
              className="rounded-xl bg-[var(--waze-surface-elevated)] px-3 py-2 tabular-nums"
            >
              <dt suppressHydrationWarning className="text-sm text-[var(--waze-text-secondary)]">
                {`${value.toLocaleString(locale)} ${currency}`}
              </dt>
              <dd suppressHydrationWarning className="font-semibold text-[var(--waze-text)]">
                {`${show(value / rate.perEuro)} €`}
              </dd>
            </div>
          ))}
        </dl>
      </WazeCard>

      {rate.kind === "fixed" ? null : (
        <WazeCard>
          <label className="block text-sm font-medium text-[var(--waze-text-secondary)]">
            {formatTemplate(g.ownRate, { currency })}
            <input
              inputMode="decimal"
              autoComplete="off"
              value={ownText ?? (own[currency] ? String(own[currency]) : "")}
              onChange={(event) => {
                setOwnText(event.target.value);
                // A rate has no thousands to group: "61.523" is a little over sixty-one.
                const value = Number(event.target.value.trim().replace(",", "."));
                setOwnRate(currency, Number.isFinite(value) && value > 0 ? value : null);
              }}
              className={FIELD}
            />
          </label>
          {rate.kind === "own" ? (
            <button
              type="button"
              onClick={() => {
                setOwnText("");
                setOwnRate(currency, null);
              }}
              className="waze-btn-secondary mt-3 min-h-11 px-4 text-sm"
            >
              {g.ownClear}
            </button>
          ) : null}
        </WazeCard>
      )}
    </>
  );
}

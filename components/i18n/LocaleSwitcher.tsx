"use client";

import { Globe } from "lucide-react";
import { LOCALES, LOCALE_NATIVE_NAME, type Locale } from "@/lib/i18n/locale";
import {
  useLocale,
  useMessages,
  useSetLocale,
} from "@/components/i18n/LocaleProvider";

export function LocaleSwitcher({
  className = "",
  selectClassName = "min-w-[9.5rem]",
  compact = false,
}: {
  className?: string;
  selectClassName?: string;
  /**
   * A small globe + "BG" pill for narrow bars. The real select lies over it,
   * invisible, so a tap still opens the phone's own list with full names.
   */
  compact?: boolean;
}) {
  const locale = useLocale();
  const setLocale = useSetLocale();
  const m = useMessages();

  const select = (extra: string) => (
    <select
      aria-label={m.locale.switch}
      value={locale}
      onChange={(event) => {
        const next = event.target.value;
        if (LOCALES.includes(next as Locale)) {
          setLocale(next as Locale);
        }
      }}
      className={extra}
    >
      {LOCALES.map((code) => (
        <option key={code} value={code}>
          {LOCALE_NATIVE_NAME[code]}
        </option>
      ))}
    </select>
  );

  if (compact) {
    return (
      <label
        className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-full border border-[var(--waze-border)] px-3 text-sm font-semibold text-[var(--waze-text)] focus-within:ring-2 focus-within:ring-[var(--waze-accent)] ${
          // Callers may give their own height and background (the map bar is 48 px on a plain surface).
          /(?:^|\s)h-\d/.test(className) ? "" : "h-11"
        } ${/(?:^|\s)bg-/.test(className) ? "" : "bg-[var(--waze-surface-elevated)]"} ${className}`}
      >
        <Globe className="h-4 w-4 text-[var(--waze-text-secondary)]" aria-hidden />
        <span aria-hidden>{locale.toUpperCase()}</span>
        {select("absolute inset-0 h-full w-full cursor-pointer appearance-none opacity-0")}
      </label>
    );
  }

  return (
    <label
      className={`inline-flex min-h-11 items-center gap-2 text-sm text-[var(--waze-text)] ${className}`}
    >
      <span className="sr-only">{m.locale.switch}</span>
      {select(
        `min-h-11 ${selectClassName} rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface-elevated)] px-3 py-2 text-sm text-[var(--waze-text)]`
      )}
    </label>
  );
}

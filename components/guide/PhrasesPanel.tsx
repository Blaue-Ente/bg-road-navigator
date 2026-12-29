"use client";

import { useState, useSyncExternalStore } from "react";
import { Volume2 } from "lucide-react";
import { useLocale, useMessages } from "@/components/i18n/LocaleProvider";
import { Said } from "@/components/guide/Said";
import { WazeCard } from "@/components/ui/WazeCard";
import { PHRASE_SECTIONS, languageOf, plain, sayPhrase } from "@/lib/guide/guide";
import { pickVoice, speak } from "@/lib/guide/speak";
import { pickText } from "@/lib/i18n/localized-field";

function onVoices(change: () => void) {
  if (!("speechSynthesis" in window)) return () => undefined;
  window.speechSynthesis.addEventListener?.("voiceschanged", change);
  window.addEventListener("online", change);
  window.addEventListener("offline", change);
  return () => {
    window.speechSynthesis.removeEventListener?.("voiceschanged", change);
    window.removeEventListener("online", change);
    window.removeEventListener("offline", change);
  };
}

function voiceFor(language: string): SpeechSynthesisVoice | null {
  if (!("speechSynthesis" in window)) return null;
  return pickVoice(window.speechSynthesis.getVoices(), language, navigator.onLine);
}

/** What to say and what the signs mean; a tap shows it large, to hold up to somebody. */
export function PhrasesPanel({ country }: { country: string }) {
  const m = useMessages();
  const g = m.countryGuide;
  const locale = useLocale();
  const language = languageOf(country);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const canSpeak = useSyncExternalStore(
    onVoices,
    () => voiceFor(language) !== null,
    () => false
  );

  if (language === locale) {
    return (
      <WazeCard>
        <p className="text-base text-[var(--waze-text)]">{g.sameLanguage}</p>
      </WazeCard>
    );
  }

  const titles: Record<string, string> = {
    basics: g.secBasics,
    road: g.secRoad,
    food: g.secFood,
    shop: g.secShop,
    stay: g.secStay,
    help: g.secHelp,
    numbers: g.secNumbers,
    signs: g.secSigns,
  };
  const wanted = plain(query.trim());
  const sections = PHRASE_SECTIONS.map((section) => ({
    id: section.id,
    rows: section.phrases.flatMap((phrase) => {
      const spoken = sayPhrase(language, phrase.id, locale);
      if (!spoken) return [];
      const meaning = pickText(locale, phrase);
      const found = !wanted || plain(`${meaning} ${spoken.text} ${spoken.said ?? ""}`).includes(wanted);
      return found ? [{ id: phrase.id, meaning, ...spoken }] : [];
    }),
  })).filter((section) => section.rows.length > 0);

  return (
    <>
      <div>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={g.search}
          aria-label={g.search}
          className="focus-ring min-h-12 w-full rounded-xl border border-[var(--waze-border)] bg-[var(--waze-surface)] px-3 text-base text-[var(--waze-text)]"
        />
        <p className="mt-2 px-1 text-sm text-[var(--waze-text-secondary)]">{g.showHint}</p>
      </div>
      {sections.length === 0 ? (
        <WazeCard>
          <p className="text-sm text-[var(--waze-text-secondary)]">{g.nothing}</p>
        </WazeCard>
      ) : null}
      {sections.map((section) => (
        <WazeCard key={section.id}>
          <h2 className="text-base font-semibold text-[var(--waze-text)]">{titles[section.id]}</h2>
          <ul className="mt-1 divide-y divide-[var(--waze-border)]">
            {section.rows.map((row) => {
              const large = open === row.id;
              return (
                <li key={row.id} className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-expanded={large}
                    onClick={() => setOpen(large ? null : row.id)}
                    className="min-h-11 min-w-0 flex-1 py-2.5 text-left"
                  >
                    <span className="block text-sm text-[var(--waze-text-secondary)]">{row.meaning}</span>
                    <span
                      lang={language}
                      translate="no"
                      className={`block font-semibold break-words text-[var(--waze-text)] ${
                        large ? "py-2 text-4xl leading-tight" : "text-base"
                      }`}
                    >
                      {row.text}
                    </span>
                    {row.said && row.said !== row.text ? (
                      <span
                        translate="no"
                        className={`block text-[var(--waze-accent-text)] ${large ? "text-lg" : "text-sm"}`}
                      >
                        <Said text={row.said} />
                      </span>
                    ) : null}
                  </button>
                  {canSpeak ? (
                    <button
                      type="button"
                      aria-label={`${g.listen}: ${row.meaning}`}
                      onClick={() => {
                        const voice = voiceFor(language);
                        if (voice) speak(row.text, voice);
                      }}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--waze-surface-elevated)] text-[var(--waze-text-secondary)]"
                    >
                      <Volume2 className="h-5 w-5" aria-hidden />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </WazeCard>
      ))}
      <p className="px-1 text-sm text-[var(--waze-text-secondary)]">{g.machine}</p>
    </>
  );
}

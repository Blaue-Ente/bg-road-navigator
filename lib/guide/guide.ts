import countries from "@/lib/data/guide/countries.json";
import phrases from "@/lib/data/guide/phrases.json";
import type { Localized } from "@/lib/i18n/localized-field";
import type { Locale } from "@/lib/i18n/locale";

export interface Dish extends Localized {
  name: string;
  /** How a Bulgarian would say it. */
  said: string;
  tags: string[];
}

export interface CountryGuide {
  food: Dish[];
  drinks: Dish[];
  tips: Localized[];
}

export interface Phrase extends Localized {
  id: string;
}

const COUNTRIES = countries as Record<string, CountryGuide>;
const LANGUAGES = phrases.languages as Record<string, Record<string, string[]>>;
export const PHRASE_SECTIONS = phrases.sections as Array<{ id: string; phrases: Phrase[] }>;

const COUNTRY_LANGUAGE: Record<string, string> = {
  TR: "tr", GR: "el", RO: "ro", RS: "sr", MK: "mk", AL: "sq", XK: "sq", BA: "sr",
  ME: "sr", HR: "hr", SI: "sl", HU: "hu", AT: "de", DE: "de", IT: "it", BG: "bg",
};

export const GUIDE_COUNTRIES = Object.keys(COUNTRIES);

export function guideFor(country: string): CountryGuide {
  return COUNTRIES[country] ?? COUNTRIES.TR!;
}

export function languageOf(country: string): string {
  return COUNTRY_LANGUAGE[country] ?? "en";
}

/** Shown before the driver has chosen: the busiest way out of the reader's country. */
export function defaultCountry(locale: Locale): string {
  return locale === "bg" ? "TR" : "BG";
}

const LETTERS: Record<string, string> = Object.fromEntries(
  (
    "\u0430a \u0431b \u0432v \u0433g \u0434d \u0435e \u0436zh \u0437z \u0438i \u0439y \u043ak \u043bl " +
    "\u043cm \u043dn \u043eo \u043fp \u0440r \u0441s \u0442t \u0443u \u0444f \u0445h \u0446ts " +
    "\u0447ch \u0448sh \u0449sht \u044aa \u044cy \u044eyu \u044fya \u0453gj \u0455dz \u0458j \u0459lj " +
    "\u045anj \u045ckj \u045fdzh"
  )
    .split(" ")
    .map((pair) => [pair[0]!, pair.slice(1)])
);

/** Bulgarian or Macedonian letters, and our Bulgarian sound notes, in Latin ones. */
export function latin(text: string): string {
  return [...text]
    .map((letter) => {
      const low = LETTERS[letter.toLowerCase()];
      if (!low) return letter;
      return letter === letter.toLowerCase() ? low : low[0]!.toUpperCase() + low.slice(1);
    })
    .join("");
}

export interface SpokenPhrase {
  text: string;
  /** How to say it, or null when the reader can read it as it stands. */
  said: string | null;
}

/** The phrase in the country's language, with help for this reader's alphabet. */
export function sayPhrase(language: string, id: string, locale: Locale): SpokenPhrase | null {
  const row = LANGUAGES[language]?.[id];
  if (!row) return null;
  const text = row[0]!;
  const note = row[1];
  if (locale === "bg") return { text, said: note ?? null };
  // Latin languages read well enough as written; other alphabets need the sounds.
  if (language === "bg" || language === "mk") return { text, said: latin(text) };
  if (language === "el" && note) return { text, said: latin(note) };
  return { text, said: null };
}

/** Marks and case do not matter in a search. */
export function plain(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\u0131/g, "i");
}

import type { Locale } from "@/lib/i18n/locale";

/** A paragraph, or a list of short points. */
export type LegalBlock = { p: string } | { list: string[] };

export interface LegalSection {
  heading: string;
  blocks: LegalBlock[];
}

export interface LegalDoc {
  intro: string;
  sections: LegalSection[];
}

/** The texts exist in Bulgarian and English; Turkish and Romanian readers get English. */
export type LegalLanguage = "bg" | "en";

/** Shown in place of an operator detail that is not set yet. */
export const MISSING_DETAIL: Record<LegalLanguage, string> = {
  bg: "(предстои)",
  en: "(to be added)",
};

export function legalLanguage(locale: Locale): LegalLanguage {
  return locale === "bg" ? "bg" : "en";
}

/** Fills {operator}, {address}, {email}, {product} and {site}. */
export function fillLegal(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (match, key: string) => vars[key] ?? match);
}

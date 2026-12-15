/**
 * Facts and questions for one border crossing's own page (/borders/[id]).
 * Pure: it reads only our own table (typical waits by hour, documents,
 * vehicles, neighbours), never Nakordoni data, so the server-rendered page
 * that search engines and answer engines read holds no third-party values.
 */
import { getAlternativeCrossingIds } from "@/lib/constants/border-alternatives";
import {
  BORDER_CROSSINGS,
  borderCrossingName,
  borderNotesText,
  noBorderControl,
  type BorderCrossing,
} from "@/lib/constants/border-crossings";
import { formatTemplate } from "@/lib/i18n/format-template";
import type { Locale } from "@/lib/i18n/locale";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";
import { countryName } from "@/lib/geo/country-name";
import { DANUBE_BRIDGE_TOLLS } from "@/lib/costs/price-tables";
import { quietWindow, type QuietWindow } from "@/lib/borders/quiet-window";

export interface CrossingFacts {
  id: string;
  name: string;
  notes: string;
  /** Country codes, Bulgaria first, as in the table ("BG - RS"). */
  countries: string[];
  countriesLabel: string;
  coords: { lng: number; lat: number };
  minWait: number;
  maxWait: number;
  peak: { hour: number; minutes: number };
  quiet: QuietWindow | null;
  allDay: boolean;
  hours: string;
  documents: string[];
  vehicles: string[];
  alternatives: Array<{ id: string; name: string }>;
  /** Inside Schengen: no passport or customs check. */
  noControl: boolean;
  /** Passenger-car toll in euro by direction, for the Danube bridges. */
  toll: { BG_RO: number; RO_BG: number } | null;
}

/** The day the bridge tolls were read, shown with them. */
export const BRIDGE_TOLLS_CHECKED_ON = "15.12.2026";

export interface FaqItem {
  question: string;
  answer: string;
}

/** Crossings that get their own page: the Bulgarian ones in our table. */
export function crossingPageIds(): string[] {
  return BORDER_CROSSINGS.filter((c) => c.region === "bulgaria").map((c) => c.id);
}

export function findCrossing(id: string): BorderCrossing | undefined {
  return BORDER_CROSSINGS.find((c) => c.id === id && c.region === "bulgaria");
}

/** A window end of 24 reads "24"; one past midnight (25) reads "1". */
export function clockHour(hour: number): number {
  return hour === 24 ? 24 : hour % 24;
}

export function crossingFacts(
  crossing: BorderCrossing,
  locale: Locale,
  m: MessageCatalog
): CrossingFacts {
  const hourly = crossing.typical_wait_minutes;
  const countries = crossing.country_pair.split("-").map((c) => c.trim().toUpperCase());
  let peakHour = 0;
  hourly.forEach((v, i) => {
    if (v > hourly[peakHour]!) peakHour = i;
  });
  const alternatives = getAlternativeCrossingIds(crossing.id)
    .map((altId) => BORDER_CROSSINGS.find((c) => c.id === altId))
    .filter((c): c is BorderCrossing => Boolean(c))
    .map((c) => ({ id: c.id, name: borderCrossingName(c, locale) }));
  return {
    id: crossing.id,
    name: borderCrossingName(crossing, locale),
    notes: borderNotesText(locale, crossing),
    countries,
    countriesLabel: countries.map((c) => countryName(c, locale)).join(" – "),
    coords: crossing.coords,
    minWait: Math.min(...hourly),
    maxWait: Math.max(...hourly),
    peak: { hour: peakHour, minutes: hourly[peakHour]! },
    quiet: quietWindow(hourly),
    allDay: /^00:00\s*-\s*24:00$/.test(crossing.working_hours.trim()),
    hours: crossing.working_hours,
    documents: (crossing.document_codes ?? [])
      .filter((code) => code === "id_card" || code === "passport")
      .map((code) => m.borders.doc[code]),
    vehicles: (crossing.vehicle_codes ?? []).map((code) => m.borders.vehicle[code]),
    alternatives,
    noControl: noBorderControl(crossing),
    toll: DANUBE_BRIDGE_TOLLS[crossing.id] ?? null,
  };
}

/** The usual-wait sentence: plain range, or "no border control" first. */
export function rangeSentence(facts: CrossingFacts, m: MessageCatalog): string {
  return formatTemplate(facts.noControl ? m.crossing.openRangeText : m.crossing.rangeText, {
    min: String(facts.minWait),
    max: String(facts.maxWait),
  });
}

/** The toll answer for a Danube bridge, or null. */
export function tollText(facts: CrossingFacts, m: MessageCatalog): string | null {
  if (!facts.toll) return null;
  const price = (eur: number) =>
    eur > 0 ? `${Number.isInteger(eur) ? eur : eur.toFixed(1)} €` : m.crossing.tollFree;
  return formatTemplate(m.crossing.tollA, {
    bgro: price(facts.toll.BG_RO),
    robg: price(facts.toll.RO_BG),
    date: BRIDGE_TOLLS_CHECKED_ON,
  });
}

/** The "best time" sentence, shared by the page body and the FAQ answer. */
export function bestTimeText(facts: CrossingFacts, m: MessageCatalog): string {
  if (!facts.quiet) return m.crossing.flatText;
  const quiet = formatTemplate(m.crossing.quietText, {
    from: String(clockHour(facts.quiet.from)),
    to: String(clockHour(facts.quiet.to)),
    minutes: String(facts.quiet.minutes),
  });
  const peak = formatTemplate(m.crossing.peakText, {
    hour: String(facts.peak.hour),
    minutes: String(facts.peak.minutes),
  });
  return `${quiet} ${peak}`;
}

export function crossingFaq(facts: CrossingFacts, m: MessageCatalog): FaqItem[] {
  const vars = { name: facts.name };
  const items: FaqItem[] = [
    {
      question: formatTemplate(m.crossing.faqWaitQ, vars),
      answer: formatTemplate(facts.noControl ? m.crossing.faqOpenWaitA : m.crossing.faqWaitA, {
        min: String(facts.minWait),
        max: String(facts.maxWait),
      }),
    },
    {
      question: formatTemplate(m.crossing.faqBestQ, vars),
      answer: `${bestTimeText(facts, m)} ${m.crossing.estimateNote}`,
    },
  ];
  const toll = tollText(facts, m);
  if (toll) {
    items.push({ question: formatTemplate(m.crossing.tollQ, vars), answer: toll });
  }
  if (facts.documents.length > 0) {
    items.push({
      question: formatTemplate(m.crossing.faqDocsQ, vars),
      answer: `${formatTemplate(m.crossing.docs, { list: facts.documents.join(", ") })} ${m.crossing.faqDocsOther}`,
    });
  }
  items.push({
    question: formatTemplate(m.crossing.faqHoursQ, vars),
    answer: facts.allDay
      ? m.crossing.hoursAllDay
      : formatTemplate(m.crossing.hours, { hours: facts.hours }),
  });
  if (facts.alternatives.length > 0) {
    items.push({
      question: formatTemplate(m.crossing.faqAltQ, vars),
      answer: formatTemplate(m.crossing.faqAltA, {
        list: facts.alternatives.map((a) => a.name).join(", "),
      }),
    });
  }
  return items;
}

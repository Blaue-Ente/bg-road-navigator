import { describe, expect, it } from "vitest";
import { clockIn } from "@/lib/guide/clock";
import {
  GUIDE_COUNTRIES,
  PHRASE_SECTIONS,
  guideFor,
  languageOf,
  latin,
  plain,
  sayPhrase,
} from "@/lib/guide/guide";
import { BUILT_IN_RATES, currencyOf, parseAmount, rateFor, rateIsOld, usualAmounts } from "@/lib/guide/money";
import { pickVoice } from "@/lib/guide/speak";

const CYRILLIC = /[\u0400-\u04ff]/;

describe("country guide content", () => {
  it("has every phrase in every language of the guide", () => {
    for (const country of GUIDE_COUNTRIES) {
      const language = languageOf(country);
      for (const { phrases, id: section } of PHRASE_SECTIONS) {
        for (const { id } of phrases) {
          const row = sayPhrase(language, id, "bg");
          expect(row?.text, `${language} ${id}`).toBeTruthy();
          if (section !== "signs" && language !== "bg") expect(row?.said, `${language} ${id}`).toMatch(CYRILLIC);
        }
      }
    }
  });

  it("explains itself in the reader's language", () => {
    for (const country of GUIDE_COUNTRIES) {
      const { food, drinks, tips } = guideFor(country);
      expect(food.length).toBeGreaterThanOrEqual(5);
      expect(drinks.length).toBeGreaterThanOrEqual(2);
      for (const text of [...food, ...drinks, ...tips]) {
        expect(text.bg).toMatch(CYRILLIC);
        for (const locale of ["en", "tr", "ro"] as const) {
          expect(text[locale]).toBeTruthy();
          expect(text[locale]).not.toMatch(CYRILLIC);
        }
      }
    }
  });

  it("writes other alphabets in Latin letters for those who read them", () => {
    expect(latin("\u0429\u0430\u0441\u0442\u0438\u0435")).toBe("Shtastie");
    for (const language of ["el", "mk", "bg"]) {
      for (const { phrases } of PHRASE_SECTIONS) {
        for (const { id } of phrases) {
          expect(sayPhrase(language, id, "en")?.said, `${language} ${id}`).not.toMatch(/[\u0370-\u04ff]/);
        }
      }
    }
    expect(sayPhrase("tr", "hello", "en")).toEqual({ text: "Merhaba", said: null });
  });

  it("finds words without their marks", () => {
    expect(plain("Teşekkür ederim")).toContain("tesekkur");
    expect(plain("Açık")).toBe("acik");
  });

  it("knows the clock", () => {
    const at = Date.parse("2026-12-29T10:00:00Z");
    expect(clockIn("TR", at, "bg")).toMatch(/^13:00/);
    expect(clockIn("RS", at, "bg")).toMatch(/^11:00/);
  });
});

describe("money", () => {
  it("reads amounts the way they are written", () => {
    const cases: Array<[string, number | null]> = [
      ["1250", 1250], ["1.250", 1250], ["1,250", 1250], ["1.250,50", 1250.5], ["1,250.50", 1250.5],
      ["12,5", 12.5], ["12.50", 12.5], ["0.500", 0.5], ["1 250", 1250], ["1.250.000", 1250000],
      [",5", 0.5], ["5,", 5], ["", null], ["abc", null], ["-5", null],
    ];
    for (const [text, value] of cases) expect(parseAmount(text), text).toBe(value);
  });

  it("prefers the own rate, then the newest", () => {
    const newer = { date: "2027-02-01", rates: { TRY: 60 } };
    const older = { date: "2026-01-01", rates: { TRY: 50 } };
    expect(rateFor("TRY", newer, { TRY: 58 })).toMatchObject({ perEuro: 58, kind: "own" });
    expect(rateFor("TRY", newer, {})).toMatchObject({ perEuro: 60, date: "2027-02-01" });
    expect(rateFor("TRY", older, {})).toMatchObject({ date: BUILT_IN_RATES.date });
    expect(rateFor("BAM", null, {})).toEqual({ perEuro: 1.95583, date: null, kind: "fixed" });
    expect(rateFor("ALL", newer, {})?.date).toBe(BUILT_IN_RATES.date);
  });

  it("has a rate for every currency in the guide", () => {
    for (const country of GUIDE_COUNTRIES) {
      const currency = currencyOf(country);
      if (currency !== "EUR") expect(rateFor(currency, null, {})?.perEuro, country).toBeGreaterThan(0);
    }
  });

  it("offers round amounts and notices an old rate", () => {
    expect(usualAmounts(55)).toEqual([50, 100, 200, 500, 1000, 2000]);
    const now = Date.parse("2026-12-29T10:00:00Z");
    expect(rateIsOld("2026-12-28", now)).toBe(false);
    expect(rateIsOld("2026-12-10", now)).toBe(true);
    expect(rateIsOld(null, now)).toBe(false);
  });
});

describe("reading aloud", () => {
  const voices = [
    { lang: "en-US", localService: true },
    { lang: "hr-HR", localService: true },
    { lang: "tr_TR", localService: false },
  ];
  it("never lets a foreign voice read, and needs one on the device when offline", () => {
    expect(pickVoice(voices, "el", true)).toBeNull();
    expect(pickVoice(voices, "sr", false)?.lang).toBe("hr-HR");
    expect(pickVoice(voices, "tr", false)).toBeNull();
    expect(pickVoice(voices, "tr", true)?.lang).toBe("tr_TR");
  });
});

import { describe, expect, it } from "vitest";
import {
  bestTimeText,
  clockHour,
  crossingFacts,
  crossingFaq,
  crossingPageIds,
  findCrossing,
} from "@/lib/borders/crossing-page";
import { catalog } from "@/lib/i18n/locale";

describe("crossing pages", () => {
  it("gives every Bulgarian crossing a page", () => {
    const ids = crossingPageIds();
    expect(ids).toContain("kalotina");
    expect(ids).toContain("kapitan-andreevo");
    expect(ids.length).toBe(17);
    expect(findCrossing("nickelsdorf")).toBeUndefined();
  });

  it("builds facts from our own typical table", () => {
    const m = catalog("bg");
    const facts = crossingFacts(findCrossing("kalotina")!, "bg", m);
    expect(facts.name).toBe("Калотина");
    expect(facts.countries).toEqual(["BG", "RS"]);
    expect(facts.minWait).toBe(15);
    expect(facts.maxWait).toBe(40);
    expect(facts.peak).toEqual({ hour: 10, minutes: 40 });
    expect(facts.allDay).toBe(true);
    expect(facts.documents).toEqual(["Лична карта", "Паспорт"]);
    expect(facts.alternatives.map((a) => a.id)).toEqual(["strezimirovtsi", "oltomantsi"]);
    expect(bestTimeText(facts, m)).toContain("10 ч");
  });

  it("writes one question per known fact, in the reader's language", () => {
    const m = catalog("en");
    const facts = crossingFacts(findCrossing("kulata")!, "en", m);
    const faq = crossingFaq(facts, m);
    expect(faq[0]!.question).toBe("How long is the wait at Kulata right now?");
    expect(faq.some((f) => f.answer.includes("Promachon"))).toBe(true);
    for (const item of faq) {
      expect(item.answer).not.toMatch(/\{\w+\}/);
      expect(item.question).not.toMatch(/\{\w+\}/);
    }
  });

  it("shows a window past midnight on the clock", () => {
    expect(clockHour(24)).toBe(24);
    expect(clockHour(25)).toBe(1);
    expect(clockHour(3)).toBe(3);
  });
});

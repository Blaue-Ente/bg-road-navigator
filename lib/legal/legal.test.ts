import { describe, expect, it } from "vitest";
import { aiLegalVars } from "@/lib/legal/ai-recipients";
import { operatorComplete, operatorDetails } from "@/lib/legal/operator";
import { PRIVACY } from "@/lib/legal/privacy";
import { TERMS } from "@/lib/legal/terms";
import { fillLegal, legalLanguage, type LegalDoc } from "@/lib/legal/types";

const PLACEHOLDER = /\{(\w+)\}/g;
const KNOWN = new Set(["operator", "address", "email", "product", "site", "ai", "aiProcessors"]);

function allText(doc: LegalDoc): string {
  return [
    doc.intro,
    ...doc.sections.flatMap((section) => [
      section.heading,
      ...section.blocks.flatMap((block) => ("p" in block ? [block.p] : block.list)),
    ]),
  ].join("\n");
}

describe("operator details", () => {
  it("trims values and drops an e-mail without @", () => {
    const details = operatorDetails({
      OPERATOR_NAME: "  Test Ltd ",
      OPERATOR_ADDRESS: "1 Test Street, Sofia",
      OPERATOR_EMAIL: "privacy.example.com",
    });
    expect(details).toEqual({
      name: "Test Ltd",
      address: "1 Test Street, Sofia",
      email: null,
      phone: null,
      vatId: null,
    });
    expect(operatorComplete(details)).toBe(false);
  });

  it("is complete only with name, address and e-mail", () => {
    const details = operatorDetails({
      OPERATOR_NAME: "Test Ltd",
      OPERATOR_ADDRESS: "1 Test Street, Sofia",
      OPERATOR_EMAIL: "privacy@example.com",
    });
    expect(operatorComplete(details)).toBe(true);
    expect(operatorComplete(operatorDetails({}))).toBe(false);
  });
});

describe("legal texts", () => {
  for (const [name, doc] of [
    ["privacy", PRIVACY],
    ["terms", TERMS],
  ] as const) {
    it(`${name}: Bulgarian and English have the same sections`, () => {
      expect(doc.bg.sections.length).toBe(doc.en.sections.length);
      doc.bg.sections.forEach((section, index) => {
        expect(section.blocks.length, `${name} section ${index + 1}`).toBe(
          doc.en.sections[index]!.blocks.length
        );
      });
    });

    it(`${name}: names the operator and uses only known placeholders`, () => {
      for (const language of ["bg", "en"] as const) {
        const text = allText(doc[language]);
        for (const key of ["operator", "address", "email"]) {
          expect(text, `${name}.${language}`).toContain(`{${key}}`);
        }
        const used = [...text.matchAll(PLACEHOLDER)].map((match) => match[1]!);
        expect(used.filter((key) => !KNOWN.has(key))).toEqual([]);
      }
    });
  }

  it("privacy: names the AI services through {ai} and {aiProcessors}", () => {
    for (const language of ["bg", "en"] as const) {
      const text = allText(PRIVACY[language]);
      expect(text, language).toContain("{ai}");
      expect(text, language).toContain("{aiProcessors}");
      expect(text, language).not.toMatch(/NVIDIA/);
    }
  });

  it("privacy: leaves no placeholder once every value is filled", () => {
    for (const language of ["bg", "en"] as const) {
      const vars = {
        operator: "Test Ltd",
        address: "1 Test Street, Sofia",
        email: "privacy@example.com",
        product: "Test",
        ...aiLegalVars({ texts: "openrouter", separateNvidia: true }, language),
      };
      expect(fillLegal(allText(PRIVACY[language]), vars), language).not.toMatch(PLACEHOLDER);
    }
  });

  it("fills known placeholders and leaves unknown ones", () => {
    expect(fillLegal("{operator}, {x}", { operator: "Test Ltd" })).toBe("Test Ltd, {x}");
  });

  it("gives Turkish and Romanian readers the English text", () => {
    expect(legalLanguage("bg")).toBe("bg");
    expect(legalLanguage("en")).toBe("en");
    expect(legalLanguage("tr")).toBe("en");
    expect(legalLanguage("ro")).toBe("en");
  });
});

describe("AI services in the privacy policy", () => {
  it("names NVIDIA alone by default", () => {
    for (const language of ["bg", "en"] as const) {
      const vars = aiLegalVars({ texts: "nvidia", separateNvidia: false }, language);
      expect(vars.ai).toBe("NVIDIA");
      expect(vars.aiProcessors.split("\n")).toHaveLength(1);
      expect(vars.aiProcessors).toMatch(/^NVIDIA: /);
    }
  });

  it("names OpenRouter, and NVIDIA on its own line while the car lookup still uses it", () => {
    for (const language of ["bg", "en"] as const) {
      const both = aiLegalVars({ texts: "openrouter", separateNvidia: true }, language);
      expect(both.ai).toContain("OpenRouter");
      expect(both.ai).toContain("NVIDIA");
      const lines = both.aiProcessors.split("\n");
      expect(lines).toHaveLength(2);
      expect(lines[0]).toMatch(/^OpenRouter: /);
      expect(lines[1]).toMatch(/^NVIDIA: /);

      const alone = aiLegalVars({ texts: "openrouter", separateNvidia: false }, language);
      expect(alone.ai).not.toContain("NVIDIA");
      expect(alone.aiProcessors).not.toContain("NVIDIA");
    }
  });

  it("does not name a company for the operator's own provider", () => {
    for (const language of ["bg", "en"] as const) {
      const vars = aiLegalVars({ texts: "other", separateNvidia: false }, language);
      expect(vars.ai).not.toMatch(/NVIDIA|OpenRouter/);
      expect(vars.aiProcessors).not.toMatch(/NVIDIA|OpenRouter/);
    }
  });
});

describe("impressum", () => {
  it("lists the provider, the contact and the dispute notice", async () => {
    const { impressumSections } = await import("@/lib/legal/impressum");
    const sections = impressumSections(
      operatorDetails({
        OPERATOR_NAME: "Example Ltd",
        OPERATOR_ADDRESS: "Main Street 1, 10115 Berlin, Deutschland",
        OPERATOR_EMAIL: "hello@example.com",
        OPERATOR_PHONE: "+49 30 123 456",
      }),
      "bg",
      "(предстои)"
    );
    expect(sections.map((s) => s.heading)).toEqual([
      "Angaben gemäß § 5 DDG",
      "Kontakt",
      "Verbraucherstreitbeilegung",
    ]);
    expect(sections[0].lines.map((l) => l.text)).toEqual([
      "Example Ltd",
      "Main Street 1",
      "10115 Berlin",
      "Deutschland",
    ]);
    expect(sections[1].lines).toEqual([
      { label: "E-Mail", text: "hello@example.com", href: "mailto:hello@example.com" },
      { label: "Telefon", text: "+49 30 123 456", href: "tel:+4930123456" },
    ]);
    expect(sections[0].translated).toBe("Данни за доставчика");
  });

  it("shows the placeholder and adds the VAT ID only when set", async () => {
    const { impressumSections } = await import("@/lib/legal/impressum");
    const empty = impressumSections(operatorDetails({}), "en", "(to be added)");
    expect(empty[0].lines.map((l) => l.text)).toEqual(["(to be added)", "(to be added)"]);
    expect(empty[1].lines).toEqual([{ label: "E-Mail", text: "(to be added)" }]);
    expect(empty.some((s) => s.heading === "Umsatzsteuer-ID")).toBe(false);

    const withVat = impressumSections(operatorDetails({ OPERATOR_VAT_ID: "DE123456789" }), "en", "-");
    expect(withVat.find((s) => s.heading === "Umsatzsteuer-ID")?.lines[0].text).toContain("DE123456789");
  });

  it("turns 0049 into +49 for the phone link", async () => {
    const { telHref } = await import("@/lib/legal/impressum");
    expect(telHref("0049 157 1234")).toBe("tel:+491571234");
  });
});

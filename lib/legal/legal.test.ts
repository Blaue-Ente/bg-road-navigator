import { describe, expect, it } from "vitest";
import { operatorComplete, operatorDetails } from "@/lib/legal/operator";
import { PRIVACY } from "@/lib/legal/privacy";
import { TERMS } from "@/lib/legal/terms";
import { fillLegal, legalLanguage, type LegalDoc } from "@/lib/legal/types";

const PLACEHOLDER = /\{(\w+)\}/g;
const KNOWN = new Set(["operator", "address", "email", "product", "site"]);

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

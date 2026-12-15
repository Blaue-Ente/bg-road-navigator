import { describe, expect, it } from "vitest";
import { productName, productTagline } from "@/lib/constants/brand";
import { catalog } from "@/lib/i18n/locale";

describe("productName", () => {
  it("uses the same Priberi.me name in every language", () => {
    for (const locale of ["bg", "en", "tr", "ro"] as const) {
      expect(productName(locale)).toBe("Priberi.me");
    }
  });

  it("reads from the catalog per locale", () => {
    expect(productTagline("bg")).toBe(catalog("bg").brand.tagline);
    expect(productTagline("en")).toBe(catalog("en").brand.tagline);
    expect(productTagline("en")).not.toBe(catalog("bg").brand.tagline);
  });
});
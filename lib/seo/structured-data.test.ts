import { describe, expect, it } from "vitest";
import { crossingFacts, crossingPageIds, findCrossing } from "@/lib/borders/crossing-page";
import { catalog } from "@/lib/i18n/locale";
import { aboutFaq } from "@/lib/seo/about-faq";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";
import { breadcrumbList, faqPage, jsonLdScript, siteGraph } from "@/lib/seo/structured-data";

const site = "https://priberi.me";

describe("structured data", () => {
  it("names the organisation and its contact only when the operator set them", () => {
    const empty = siteGraph({
      site,
      description: "d",
      languages: ["bg", "en"],
      operator: { name: null, address: null, email: null },
    }) as { "@graph": Array<Record<string, unknown>> };
    const org = empty["@graph"][0]!;
    expect(org["@type"]).toBe("Organization");
    expect(org.email).toBeUndefined();
    const full = siteGraph({
      site,
      description: "d",
      languages: ["bg"],
      operator: { name: "Firma", address: "Addr", email: "kontakt@priberi.me" },
    }) as { "@graph": Array<Record<string, unknown>> };
    expect(full["@graph"][0]!.email).toBe("kontakt@priberi.me");
    expect(full["@graph"].map((n) => n["@type"])).toEqual([
      "Organization",
      "WebSite",
      "WebApplication",
    ]);
  });

  it("builds breadcrumbs and FAQ answers", () => {
    const crumbs = breadcrumbList(site, [
      { name: "Home", path: "/" },
      { name: "Borders", path: "/borders" },
    ]) as { itemListElement: Array<{ item: string; position: number }> };
    expect(crumbs.itemListElement[0]!.item).toBe(site);
    expect(crumbs.itemListElement[1]).toMatchObject({ item: `${site}/borders`, position: 2 });
    const faq = faqPage(aboutFaq(catalog("bg"))) as { mainEntity: unknown[] };
    expect(faq.mainEntity).toHaveLength(6);
  });

  it("never lets text close the script tag", () => {
    expect(jsonLdScript({ name: "</script><b>" })).not.toContain("</script>");
  });

  it("writes llms.txt with every crossing page and no placeholders", () => {
    const en = catalog("en");
    const bg = catalog("bg");
    const text = buildLlmsTxt({
      site,
      en,
      bg,
      email: "kontakt@priberi.me",
      crossings: crossingPageIds().map((id) => ({
        en: crossingFacts(findCrossing(id)!, "en", en),
        bg: crossingFacts(findCrossing(id)!, "bg", bg),
      })),
    });
    expect(text.startsWith("# Priberi.me")).toBe(true);
    expect(text).toContain(`${site}/borders/kalotina`);
    expect(text).toContain("Калотина");
    expect(text).not.toMatch(/\{\w+\}/);
  });
});

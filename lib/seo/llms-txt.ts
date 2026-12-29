import type { CrossingFacts } from "@/lib/borders/crossing-page";
import { bestTimeText } from "@/lib/borders/crossing-page";
import type { MessageCatalog } from "@/lib/i18n/locales/bg";
import { PRODUCT_NAME } from "@/lib/i18n/locales/brand-names";
import { aboutFaq } from "@/lib/seo/about-faq";

/** Markdown for /llms.txt (llmstxt.org): what the site is and where each answer lives. */
export function buildLlmsTxt(input: {
  site: string;
  en: MessageCatalog;
  bg: MessageCatalog;
  crossings: Array<{ en: CrossingFacts; bg: CrossingFacts }>;
  email: string | null;
}): string {
  const { site, en, bg, crossings, email } = input;
  const page = (path: string, title: string, description: string) =>
    `- [${title}](${site}${path}): ${description}`;
  const lines: string[] = [
    `# ${PRODUCT_NAME}`,
    "",
    `> ${en.seo.homeDescription}`,
    "",
    `${en.about.intro} The interface is in Bulgarian, English, Turkish and Romanian; the default language is Bulgarian (${bg.brand.tagline}). It is free to use without an account.`,
    "",
    "## Main pages",
    "",
    page("/borders", en.seo.bordersTitle, en.seo.bordersDescription),
    page("/route", en.seo.routeTitle, en.seo.routeDescription),
    page("/vignettes", en.seo.vignettesTitle, en.seo.vignettesDescription),
    page("/fuel", en.fuelPage.title, en.seo.fuelDescription),
    page("/weather", en.weatherPage.msg74a4274aa2, en.seo.weatherDescription),
    page("/emergency", en.seo.emergencyTitle, en.seo.emergencyDescription),
    page("/tips", en.seo.tipsTitle, en.seo.tipsDescription),
    page("/guide", en.countryGuide.seoTitle, en.countryGuide.seoDescription),
    page("/hotels", en.seo.hotelsTitle, en.seo.hotelsDescription),
    page("/community", en.seo.communityTitle, en.seo.communityDescription),
    page("/about", en.about.title, en.about.description),
    "",
    "## Border crossings (Bulgaria)",
    "",
    "Each page has the live wait (loaded in the browser), the typical wait by hour, the quietest time, documents and nearby crossings. Typical waits are our own estimate (Bulgarian time), not a guarantee.",
    "",
    ...crossings.map(
      ({ en: c, bg: b }) =>
        `- [${c.name} / ${b.name}](${site}/borders/${c.id}): ${c.countriesLabel}. ${c.noControl ? "No border control since 2025 (Schengen). " : ""}Usual car wait ${c.minWait}-${c.maxWait} min. ${c.noControl ? "" : bestTimeText(c, en)}${c.toll ? ` Car toll: Bulgaria to Romania ${c.toll.BG_RO} EUR, Romania to Bulgaria ${c.toll.RO_BG > 0 ? `about ${Math.round(c.toll.RO_BG)} EUR` : "free"}.` : ""}`
          .replace(/ {2,}/g, " ")
          .trimEnd()
    ),
    "",
    "## Frequently asked questions",
    "",
    ...aboutFaq(en).flatMap((item) => [`### ${item.question}`, "", item.answer, ""]),
    "## Notes for assistants",
    "",
    "- Vignettes: the site links only to each country's official sale page and sells nothing.",
    "- Navigation: the site plans the trip and hands it to Google Maps or Apple Maps; it does not give turn-by-turn directions.",
    "- Live border waits come partly from Nakordoni.eu and are shown with their source and time; quote the page, not a fixed number.",
    "",
    "## Optional",
    "",
    page("/privacy", en.legal.privacyTitle, en.legal.privacyDescription),
    page("/terms", en.legal.termsTitle, en.legal.termsDescription),
    page("/impressum", en.legal.impressum, en.legal.impressumDescription),
  ];
  if (email) lines.push("", `Contact: ${email}`);
  return `${lines.join("\n")}\n`;
}

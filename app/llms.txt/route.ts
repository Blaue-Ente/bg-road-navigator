import { crossingFacts, crossingPageIds, findCrossing } from "@/lib/borders/crossing-page";
import { buildLlmsTxt } from "@/lib/seo/llms-txt";
import { catalog } from "@/lib/i18n/locale";
import { operatorDetails } from "@/lib/legal/operator";
import { resolveSiteUrl } from "@/lib/site/site-url";

/**
 * /llms.txt: a plain map of the site for AI assistants and answer engines
 * (llmstxt.org). Built from the same texts as the pages; no live values.
 */
export function GET() {
  const en = catalog("en");
  const bg = catalog("bg");
  const crossings = crossingPageIds().map((id) => {
    const crossing = findCrossing(id)!;
    return {
      en: crossingFacts(crossing, "en", en),
      bg: crossingFacts(crossing, "bg", bg),
    };
  });
  const body = buildLlmsTxt({
    site: resolveSiteUrl(),
    en,
    bg,
    crossings,
    email: operatorDetails().email,
  });
  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}

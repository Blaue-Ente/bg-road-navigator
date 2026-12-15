import type { MetadataRoute } from "next";
import { crossingPageIds } from "@/lib/borders/crossing-page";
import { PUBLIC_PAGES } from "@/lib/site/public-pages";
import { resolveSiteUrl } from "@/lib/site/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = resolveSiteUrl();
  const pages = PUBLIC_PAGES.map((page) => ({
    url: page.path === "/" ? site : `${site}${page.path}`,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
  // One page per Bulgarian border crossing (/borders/kalotina, ...).
  const crossings = crossingPageIds().map((id) => ({
    url: `${site}/borders/${id}`,
    changeFrequency: "hourly" as const,
    priority: 0.8,
  }));
  return [...pages, ...crossings];
}

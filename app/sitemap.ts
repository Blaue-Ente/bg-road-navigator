import type { MetadataRoute } from "next";
import { PUBLIC_PAGES } from "@/lib/site/public-pages";
import { resolveSiteUrl } from "@/lib/site/site-url";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = resolveSiteUrl();
  return PUBLIC_PAGES.map((page) => ({
    url: page.path === "/" ? site : `${site}${page.path}`,
    changeFrequency: page.changeFrequency,
    priority: page.priority,
  }));
}

import type { MetadataRoute } from "next";
import { PRIVATE_PATHS } from "@/lib/site/public-pages";
import { resolveSiteUrl, siteIndexable } from "@/lib/site/site-url";

export default function robots(): MetadataRoute.Robots {
  const site = resolveSiteUrl();
  if (!siteIndexable()) {
    // Preview and local builds stay out of search.
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return {
    rules: { userAgent: "*", allow: "/", disallow: [...PRIVATE_PATHS] },
    sitemap: `${site}/sitemap.xml`,
    host: site,
  };
}

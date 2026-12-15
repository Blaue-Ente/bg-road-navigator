/**
 * The public address of the site, for absolute links in share previews,
 * robots.txt and the sitemap. NEXT_PUBLIC_APP_URL wins (a custom domain),
 * then Vercel's production host, then this deployment's host.
 */
export interface SiteEnv {
  [key: string]: string | undefined;
  NEXT_PUBLIC_APP_URL?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  VERCEL_PROJECT_PRODUCTION_URL?: string;
}

const LOCAL = "http://localhost:3000";

function originOf(value: string | undefined): string | undefined {
  const text = value?.trim();
  if (!text) return undefined;
  try {
    const url = new URL(text.includes("://") ? text : `https://${text}`);
    if (url.protocol !== "https:" && url.protocol !== "http:") return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}

export function resolveSiteUrl(env: SiteEnv = process.env): string {
  if (env.VERCEL_ENV === "preview") {
    return originOf(env.VERCEL_URL) ?? LOCAL;
  }
  return (
    originOf(env.NEXT_PUBLIC_APP_URL) ??
    originOf(env.VERCEL_PROJECT_PRODUCTION_URL) ??
    originOf(env.VERCEL_URL) ??
    LOCAL
  );
}

/** Search engines may index only the production site, never a preview. */
export function siteIndexable(env: SiteEnv = process.env): boolean {
  if (env.VERCEL_ENV) return env.VERCEL_ENV === "production";
  return env.NODE_ENV === "production";
}

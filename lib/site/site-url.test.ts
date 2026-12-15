import { describe, expect, it } from "vitest";
import { resolveSiteUrl, siteIndexable } from "@/lib/site/site-url";
import { PRIVATE_PATHS, PUBLIC_PAGES } from "@/lib/site/public-pages";

describe("resolveSiteUrl", () => {
  it("prefers the configured public address", () => {
    expect(
      resolveSiteUrl({
        NEXT_PUBLIC_APP_URL: "https://bgnav.eu/some/path",
        VERCEL_PROJECT_PRODUCTION_URL: "bg-road-navigator.vercel.app",
      })
    ).toBe("https://bgnav.eu");
  });

  it("falls back to the Vercel production host, then this deployment", () => {
    expect(resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "bg.vercel.app", VERCEL_URL: "x.vercel.app" })).toBe(
      "https://bg.vercel.app"
    );
    expect(resolveSiteUrl({ VERCEL_URL: "x.vercel.app" })).toBe("https://x.vercel.app");
    expect(resolveSiteUrl({})).toBe("http://localhost:3000");
  });

  it("keeps a preview on its own host and ignores bad values", () => {
    expect(
      resolveSiteUrl({ VERCEL_ENV: "preview", VERCEL_URL: "pr-1.vercel.app", NEXT_PUBLIC_APP_URL: "https://bgnav.eu" })
    ).toBe("https://pr-1.vercel.app");
    expect(resolveSiteUrl({ NEXT_PUBLIC_APP_URL: "javascript:alert(1)", VERCEL_URL: "x.vercel.app" })).toBe(
      "https://x.vercel.app"
    );
  });
});

describe("siteIndexable", () => {
  it("lets search engines in only on production", () => {
    expect(siteIndexable({ VERCEL_ENV: "production" })).toBe(true);
    expect(siteIndexable({ VERCEL_ENV: "preview", NODE_ENV: "production" })).toBe(false);
    expect(siteIndexable({ NODE_ENV: "development" })).toBe(false);
  });
});

describe("public pages", () => {
  it("never lists a private page in the sitemap", () => {
    for (const page of PUBLIC_PAGES) {
      expect(PRIVATE_PATHS.some((path) => page.path.startsWith(path))).toBe(false);
    }
  });
});

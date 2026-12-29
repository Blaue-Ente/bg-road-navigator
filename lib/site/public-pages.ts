import type { MetadataRoute } from "next";

type Frequency = NonNullable<MetadataRoute.Sitemap[number]["changeFrequency"]>;

/** Pages anyone can open without an account; the sitemap lists exactly these. */
export const PUBLIC_PAGES: ReadonlyArray<{
  path: string;
  changeFrequency: Frequency;
  priority: number;
}> = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/borders", changeFrequency: "hourly", priority: 0.9 },
  { path: "/route", changeFrequency: "weekly", priority: 0.8 },
  { path: "/vignettes", changeFrequency: "monthly", priority: 0.8 },
  { path: "/fuel", changeFrequency: "daily", priority: 0.7 },
  { path: "/emergency", changeFrequency: "monthly", priority: 0.7 },
  { path: "/tips", changeFrequency: "monthly", priority: 0.6 },
  { path: "/guide", changeFrequency: "monthly", priority: 0.6 },
  { path: "/weather", changeFrequency: "daily", priority: 0.5 },
  { path: "/hotels", changeFrequency: "weekly", priority: 0.5 },
  { path: "/community", changeFrequency: "daily", priority: 0.5 },
  { path: "/about", changeFrequency: "monthly", priority: 0.6 },
  { path: "/privacy", changeFrequency: "yearly", priority: 0.2 },
  { path: "/terms", changeFrequency: "yearly", priority: 0.2 },
  { path: "/impressum", changeFrequency: "yearly", priority: 0.1 },
];

/**
 * Kept out of search: personal pages, the operator checklist and the API
 * (a crawler on /api would spend the paid providers' quota).
 */
export const PRIVATE_PATHS = [
  "/api/",
  "/profile",
  "/settings",
  "/trips",
  "/offline",
  "/setup",
  "/admin",
  "/plan/",
  "/login",
  "/forgot-password",
  "/reset-password",
  "/register",
] as const;

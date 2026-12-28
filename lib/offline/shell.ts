/** The name used by public/sw.js; its cached pages are what opens with no connection. */
const SHELL_CACHE = "priberi-shell-v2";
const PAGES = ["/", "/offline", "/emergency"];

/**
 * Keeps the pages a driver needs offline with every build file they load, and
 * the spoken phrases. The service worker keeps only what was opened before.
 */
export async function keepAppOffline(locale: string): Promise<void> {
  if (typeof caches === "undefined") return;
  const cache = await caches.open(SHELL_CACHE);
  const files = new Set<string>([`/voice/${locale}.mp3`, "/icons/icon-192x192.png"]);
  // Parts loaded only when needed: ask for them now, so they are listed below.
  await Promise.allSettled([
    import("@/components/map/MapExperience"),
    import("@/lib/offline/find-road"),
    import("@/lib/offline/nearby"),
    import("@/lib/offline/open-trip"),
    import("@/lib/offline/way-back"),
    import("@/lib/data/offline-cities.json"),
    import("@/lib/geo/countries-along-route"),
    import("@/lib/data/speed-sections.json"),
  ]);
  for (const page of PAGES) {
    try {
      const response = await fetch(page, { cache: "reload" });
      if (!response.ok || response.redirected) continue;
      const html = await response.clone().text();
      for (const [path] of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) files.add(path);
      await cache.put(page, response);
    } catch {
      // The copy from an earlier visit stays.
    }
  }
  for (const entry of performance.getEntriesByType("resource")) {
    const url = new URL(entry.name, location.origin);
    if (url.origin === location.origin && /^\/(_next\/static|icons)\//.test(url.pathname)) {
      files.add(url.pathname + url.search);
    }
  }
  await Promise.all(
    [...files].map(async (path) => {
      try {
        if (await cache.match(path)) return;
        const response = await fetch(path);
        if (response.ok) await cache.put(path, response);
      } catch {
        // One missing file is asked for again at the next start.
      }
    })
  );
}

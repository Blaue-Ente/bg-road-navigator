/** The name used by public/sw.js; its cached pages are what opens with no connection. */
const SHELL_CACHE = "priberi-shell-v2";
const PAGES = ["/", "/offline", "/emergency", "/guide"];

/**
 * Keeps the pages a driver needs offline with every build file they load, and
 * the spoken phrases. The service worker keeps only what was opened before.
 */
export async function keepAppOffline(locale: string): Promise<void> {
  if (typeof caches === "undefined") return;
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
  await keepPages(PAGES, files);
}

/**
 * The country guide for a driver who has saved no map, and the first page, where
 * the app opens from the home screen. True when all of it is kept.
 */
export async function keepGuideOffline(): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    await import("@/lib/geo/countries-along-route");
    return await keepPages(["/", "/guide"], new Set(["/icons/icon-192x192.png"]));
  } catch {
    return false;
  }
}

/** Is the guide on this device already, also when there is no connection now? */
export async function guideIsKept(): Promise<boolean> {
  if (typeof caches === "undefined") return false;
  try {
    return Boolean(await (await caches.open(SHELL_CACHE)).match("/guide"));
  } catch {
    return false;
  }
}

/** Keeps pages with the build files they name; false when something is missing. */
async function keepPages(pages: string[], files: Set<string>): Promise<boolean> {
  const cache = await caches.open(SHELL_CACHE);
  let whole = true;
  for (const page of pages) {
    try {
      const response = await fetch(page, { cache: "reload" });
      if (!response.ok || response.redirected) {
        whole = false;
        continue;
      }
      const html = await response.clone().text();
      for (const [path] of html.matchAll(/\/_next\/static\/[^"'\\\s<>)]+/g)) files.add(path);
      await cache.put(page, response);
    } catch {
      // The copy from an earlier visit stays.
      whole = false;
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
        else whole = false;
      } catch {
        // One missing file is asked for again at the next start.
        whole = false;
      }
    })
  );
  return whole;
}

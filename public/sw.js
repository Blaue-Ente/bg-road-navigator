const CACHE = "priberi-shell-v2";
const SHELL = ["/", "/offline", "/emergency", "/guide", "/manifest.json"];

// iOS refuses a page that a service worker serves from a redirected response
// (for example a copy cached while an old address redirected here), so only
// clean, successful, same-origin answers are kept.
function cacheable(response) {
  return response && response.ok && !response.redirected && response.type === "basic";
}

// A redirected answer rebuilt as a plain one, so Safari accepts it for a page.
function clean(response) {
  if (!response || !response.redirected) return response;
  return response.blob().then(
    (body) =>
      new Response(body, {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      })
  );
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) =>
        Promise.all(
          SHELL.map((path) =>
            fetch(path, { cache: "reload" })
              .then((response) => (cacheable(response) ? cache.put(path, response) : undefined))
              .catch(() => undefined)
          )
        )
      )
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "hotspot-alert") return;
  const title = typeof data.title === "string" ? data.title : "Повишено внимание";
  const body = typeof data.body === "string" ? data.body : "";
  const tag = typeof data.tag === "string" ? data.tag : "hotspot";
  event.waitUntil(
    self.registration.showNotification(title, { body, tag, lang: "bg" })
  );
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title : "BGRN";
  const options = {
    body: typeof data.body === "string" ? data.body : "",
    tag: typeof data.tag === "string" ? data.tag : "trip",
    data: { url: typeof data.url === "string" ? data.url : "/" },
    icon: "/icons/icon-192x192.png",
    badge: "/icons/icon-192x192.png",
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((windows) => {
        for (const client of windows) {
          if (!("focus" in client)) continue;
          // Open the target page (for example the border question), then show it.
          if (url !== "/" && "navigate" in client) {
            return client.navigate(url).then((moved) => (moved || client).focus());
          }
          return client.focus();
        }
        return self.clients.openWindow(url);
      })
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;
  // React Server Component data changes with every deploy: never cache it.
  if (url.searchParams.has("_rsc") || request.headers.get("RSC")) return;

  // Build files have a hash in their name and never change: cache first.
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (cacheable(response)) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
      )
    );
    return;
  }

  const isPage = request.mode === "navigate";
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (cacheable(response)) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() =>
        caches
          .match(request)
          .then((cached) => cached || (isPage ? caches.match("/") : undefined))
          .then((cached) => cached || (isPage ? caches.match("/emergency") : undefined))
          .then((cached) => (cached ? clean(cached) : Response.error()))
      )
  );
});

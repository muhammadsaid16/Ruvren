/* Ruvren service worker — local-first PWA
   Strategy:
   - Full HTML page navigations (req.mode === 'navigate'): network-first, HTML validation, cache in PAGE_CACHE, fall back to cached HTML or /offline
   - React Server Component payloads (RSC header or _rsc param): network-first, separate RSC_CACHE to prevent HTML/RSC cache poisoning collision
   - Immutable static assets (/_next/static, icons, fonts): cache-first in STATIC_CACHE
   - Never intercept non-GET or cross-origin requests
*/
const VERSION = "ruvren-v3";
const STATIC_CACHE = VERSION + "-static";
const PAGE_CACHE = VERSION + "-pages";
const RSC_CACHE = VERSION + "-rsc";
const OFFLINE_URL = "/offline";

const STATIC_PRECACHE = [
  "/icon-192.png",
  "/icon-512.png",
  "/og-image.png",
  "/maskable-192.png",
  "/maskable-512.png",
  "/brand/ruvren-mark.png",
  "/brand/ruvren-symbol.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    Promise.all([
      // Precache offline page HTML
      caches.open(PAGE_CACHE).then(async (cache) => {
        try {
          const res = await fetch(OFFLINE_URL);
          if (res.ok) {
            await cache.put(OFFLINE_URL, res);
          }
        } catch {
          // Ignore offline fetch failure during isolated builds
        }
      }),
      // Precache static assets
      caches.open(STATIC_CACHE).then((cache) => {
        return cache.addAll(STATIC_PRECACHE).catch(() => {});
      }),
    ]).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => !k.startsWith(VERSION))
            .map((k) => caches.delete(k))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.href || "/";
  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url && "focus" in client) {
            client.navigate(targetUrl);
            return client.focus();
          }
        }
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 1. Immutable static assets -> cache-first
  // /sw.js is excluded: if it were served cache-first from STATIC_CACHE, a
  // worker fetch routed for an update check could serve its own stale file,
  // freezing the app on the old bundle and its poisoned caches.
  if (url.pathname !== "/sw.js" && (url.pathname.startsWith("/_next/static") || url.pathname.match(/\.(png|svg|ico|woff2?|css|js)$/))) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok && res.status === 200) {
            cache.put(req, res.clone());
          }
          return res;
        } catch {
          return new Response("", { status: 404 });
        }
      })
    );
    return;
  }

  const isRSC = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");

  // 2. Full HTML navigations -> network-first, HTML validation, fallback to offline
  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then(async (res) => {
          const contentType = res.headers.get("content-type") || "";
          // Only cache successful, non-partial HTML pages
          if (res.ok && res.status === 200 && contentType.includes("text/html")) {
            const copy = res.clone();
            const cache = await caches.open(PAGE_CACHE);
            await cache.put(req, copy);
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(PAGE_CACHE);
          const hit = await cache.match(req);
          // Safety check: ensure cached hit is genuinely HTML, never a poisoned RSC response
          if (hit) {
            const hitType = hit.headers.get("content-type") || "";
            if (hitType.includes("text/html")) {
              return hit;
            }
          }
          const offline = await cache.match(OFFLINE_URL);
          if (offline) return offline;
          return new Response("Offline", {
            status: 503,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        })
    );
    return;
  }

  // 3. Next.js RSC requests -> network-first in separate RSC cache (never pollute PAGE_CACHE)
  if (isRSC) {
    event.respondWith(
      fetch(req)
        .then(async (res) => {
          const contentType = res.headers.get("content-type") || "";
          if (res.ok && res.status === 200 && contentType.includes("text/x-component")) {
            const copy = res.clone();
            const cache = await caches.open(RSC_CACHE);
            await cache.put(req, copy);
          }
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(RSC_CACHE);
          const hit = await cache.match(req);
          if (hit) return hit;
          return new Response("", {
            status: 503,
            headers: { "Content-Type": "text/plain" },
          });
        })
    );
    return;
  }
});

/* Ahbee AI service worker.
 *
 * Strategy:
 * - Navigations: network-first, falling back to the cached app shell
 *   ("/index.html") so the installed app still opens offline.
 * - Static assets (JS/CSS/images/fonts): cache-first, then network.
 * - API calls (/api/*) and cross-origin requests (Supabase, payment
 *   providers, social platforms) are NEVER intercepted or cached, so
 *   auth, billing and OAuth flows always hit the network directly.
 */

const CACHE_NAME = "ahbee-ai-v1";
const APP_SHELL = [
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/icons/icon-192.svg",
  "/icons/icon-512.svg",
  "/icons/icon-maskable-512.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);

  // Never touch API traffic or cross-origin requests (Supabase auth/data,
  // Paystack/Paddle, OAuth callbacks, external images).
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/")) return;

  // Page navigations: network first, cached shell as offline fallback.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/index.html", copy));
          return response;
        })
        .catch(async () => {
          const cache = await caches.open(CACHE_NAME);
          const shell = await cache.match("/index.html");
          return shell || Response.error();
        })
    );
    return;
  }

  // Static assets: cache first, then network (and cache the result).
  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
    )
  );
});

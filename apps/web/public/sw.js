/* ChetMedia PWA — offline shell + static cache. Never cache HLS / video / APIs / HTML navigations automatically.
 * Explicit offline episode downloads live in OFFLINE_CACHE and are served only when present. */
const CACHE_VERSION = "chetmedia-shell-v6";
const OFFLINE_CACHE = "chetmedia-offline-episodes-v1";
const PRECACHE_URLS = [
  "/",
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
];

function isStreamingRequest(url) {
  const path = url.pathname;
  if (path.startsWith("/api/proxy/hls")) return true;
  if (path.startsWith("/api/proxy/")) return true;
  if (/\.(m3u8|ts|m4s|mp4|webm|mkv|mpd)(\?|$)/i.test(path)) return true;
  if (/\.(m3u8|ts|m4s|mp4|webm|mkv|mpd)(\?|$)/i.test(url.search)) return true;
  return false;
}

function isApiRequest(url) {
  return url.pathname.startsWith("/api/");
}

function isStaticAsset(url) {
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/icons/") ||
    /\.(svg|ico|png|webp|jpg|jpeg|woff2?)$/i.test(url.pathname)
  );
}

function isManagedCache(key) {
  return key === CACHE_VERSION || key === OFFLINE_CACHE || key.startsWith("chetmedia-offline");
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_VERSION)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((key) => !isManagedCache(key)).map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Same-origin only; never intercept cross-origin CDNs / stream hosts.
  if (url.origin !== self.location.origin) return;

  // Streams / media proxies: network-first, fall back to explicit offline episode cache only.
  // Never put() here — downloads are written by the page via Cache API.
  if (isStreamingRequest(url)) {
    event.respondWith(
      fetch(request)
        .then((response) => response)
        .catch(async () => {
          const cached = await caches.open(OFFLINE_CACHE).then((c) => c.match(request));
          return cached || Response.error();
        }),
    );
    return;
  }

  // API: network-only (auth, progress, search, etc.) — never cache.
  if (isApiRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  // Navigations / RSC / HTML: network-first, offline fallback to precached "/".
  // Do NOT put personalized HTML into Cache Storage (auth/session + unbounded growth).
  if (
    request.mode === "navigate" ||
    request.destination === "document" ||
    url.pathname.startsWith("/_next/data/") ||
    (request.headers.get("accept") || "").includes("text/html")
  ) {
    event.respondWith(
      fetch(request).catch(async () => {
        // Never substitute a failed /anime or /watch navigation with the
        // homepage — that looks like "тайтл пропал, кинуло на главную".
        if (url.pathname === "/" || url.pathname === "") {
          const shell = await caches.match("/");
          return shell || Response.error();
        }
        const offline = await caches.match("/offline.html");
        return offline || Response.error();
      }),
    );
    return;
  }

  // Static assets: cache-first (versioned hashes under /_next/static/)
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      }),
    );
    return;
  }

  // Default: network-only — avoid caching arbitrary GETs (RSC payloads, etc.)
  event.respondWith(fetch(request));
});

/* ChetMedia PWA — offline shell + static cache. Never cache HLS / video streams. */
const CACHE_VERSION = "chetmedia-shell-v1";
const PRECACHE_URLS = [
  "/",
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
          keys
            .filter((key) => key !== CACHE_VERSION)
            .map((key) => caches.delete(key)),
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

  // Critical: HLS playlists, segments, and media proxies must hit the network.
  if (isStreamingRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  // API: network-only (auth, progress, search, etc.)
  if (isApiRequest(url)) {
    event.respondWith(fetch(request));
    return;
  }

  // App shell navigations: network-first, fall back to cached "/"
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const shell = await caches.match("/");
          return shell || Response.error();
        }),
    );
    return;
  }

  // Static assets: cache-first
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

  // Default: network-first with cache fallback
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((r) => r || Response.error())),
  );
});

/**
 * PWA install detection + best-effort offline episode caching (Cache API).
 * Never auto-caches streams from the service worker — only explicit user downloads.
 */

export const OFFLINE_CACHE_NAME = "chetmedia-offline-episodes-v1";
/** Soft cap so one download cannot fill a small VPS/user device disk. */
const MAX_OFFLINE_BYTES = 450 * 1024 * 1024;
const MAX_HLS_SEGMENTS = 120;

export type OfflineEpisodeMeta = {
  slug: string;
  episode: number;
  title: string;
  url: string;
  savedAt: number;
};

function metaKey(slug: string, episode: number) {
  return `chetmedia-offline-meta:${slug}:${episode}`;
}

export function isInstalledPwa(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(display-mode: standalone)").matches) return true;
    if (window.matchMedia("(display-mode: fullscreen)").matches) return true;
    if (window.matchMedia("(display-mode: minimal-ui)").matches) return true;
  } catch {
    /* ignore */
  }
  const nav = navigator as Navigator & { standalone?: boolean };
  return nav.standalone === true;
}

/** Rough mobile / phone UI — download CTA is PWA-mobile only. */
export function isMobileViewport(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (window.matchMedia("(max-width: 768px)").matches) return true;
    if (window.matchMedia("(pointer: coarse)").matches && window.innerWidth < 1024) {
      return true;
    }
  } catch {
    /* ignore */
  }
  return /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "");
}

export function readOfflineMeta(
  slug: string,
  episode: number,
): OfflineEpisodeMeta | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(metaKey(slug, episode));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflineEpisodeMeta;
    if (!parsed?.url || parsed.slug !== slug || parsed.episode !== episode) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeOfflineMeta(meta: OfflineEpisodeMeta) {
  try {
    localStorage.setItem(metaKey(meta.slug, meta.episode), JSON.stringify(meta));
  } catch {
    /* ignore */
  }
}

export function clearOfflineMeta(slug: string, episode: number) {
  try {
    localStorage.removeItem(metaKey(slug, episode));
  } catch {
    /* ignore */
  }
}

function absoluteUrl(url: string): string {
  if (typeof window === "undefined") return url;
  try {
    return new URL(url, window.location.origin).href;
  } catch {
    return url;
  }
}

async function putResponse(
  cache: Cache,
  requestUrl: string,
  response: Response,
): Promise<void> {
  if (!response.ok) {
    throw new Error(`http_${response.status}`);
  }
  const len = Number(response.headers.get("content-length") || 0);
  if (Number.isFinite(len) && len > MAX_OFFLINE_BYTES) {
    throw new Error("too_large");
  }
  await cache.put(requestUrl, response.clone());
}

/** Parse same-origin (or absolute) segment URLs from an HLS playlist body. */
function parseHlsSegmentUrls(playlistText: string, playlistUrl: string): string[] {
  const base = new URL(playlistUrl, typeof window !== "undefined" ? window.location.href : undefined);
  const out: string[] = [];
  for (const line of playlistText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    try {
      out.push(new URL(trimmed, base).href);
    } catch {
      /* skip */
    }
  }
  return out;
}

function isMasterPlaylist(text: string) {
  return /#EXT-X-STREAM-INF/i.test(text);
}

/**
 * Best-effort offline download for a same-origin proxied stream URL.
 * MP4: single PUT. HLS: playlist + capped segment set.
 */
export async function downloadEpisodeOffline(opts: {
  slug: string;
  episode: number;
  title: string;
  streamUrl: string;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (typeof window === "undefined" || !("caches" in window)) {
    return { ok: false, reason: "Кэш недоступен в этом браузере." };
  }
  if (!isInstalledPwa()) {
    return {
      ok: false,
      reason:
        "Сначала установите ChetMedia как приложение (PWA), затем скачивание станет доступно.",
    };
  }

  const url = absoluteUrl(opts.streamUrl);
  if (!url.startsWith(window.location.origin)) {
    return {
      ok: false,
      reason: "Этот источник нельзя сохранить офлайн (чужой домен / CORS).",
    };
  }

  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const res = await fetch(url, { credentials: "same-origin", cache: "no-store" });
    if (!res.ok) {
      return {
        ok: false,
        reason:
          res.status === 403 || res.status === 401
            ? "CDN запретил сохранение этого потока."
            : `Не удалось скачать поток (HTTP ${res.status}).`,
      };
    }

    const ct = (res.headers.get("content-type") || "").toLowerCase();
    const isPlaylist =
      ct.includes("mpegurl") ||
      ct.includes("m3u8") ||
      /\.m3u8(\?|$)/i.test(url) ||
      url.includes("/api/proxy/hls");

    if (isPlaylist) {
      let playlistUrl = url;
      let text = await res.text();

      // Master playlist → pick first variant (usually highest listed first or ABR).
      if (isMasterPlaylist(text)) {
        const variants = parseHlsSegmentUrls(text, playlistUrl).filter((u) =>
          u.startsWith(window.location.origin),
        );
        const variant = variants[0];
        if (!variant) {
          return {
            ok: false,
            reason: "В плейлисте нет доступных вариантов качества для офлайн.",
          };
        }
        const variantRes = await fetch(variant, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!variantRes.ok) {
          return {
            ok: false,
            reason: `Не удалось скачать вариант потока (HTTP ${variantRes.status}).`,
          };
        }
        text = await variantRes.text();
        playlistUrl = variant;
        await cache.put(
          playlistUrl,
          new Response(text, {
            status: 200,
            headers: {
              "Content-Type":
                variantRes.headers.get("content-type") ||
                "application/vnd.apple.mpegurl",
            },
          }),
        );
        // Also map the original master URL to the media playlist for simpler playback.
        await cache.put(
          url,
          new Response(text, {
            status: 200,
            headers: {
              "Content-Type": "application/vnd.apple.mpegurl",
            },
          }),
        );
      } else {
        await cache.put(
          playlistUrl,
          new Response(text, {
            status: 200,
            headers: {
              "Content-Type":
                res.headers.get("content-type") || "application/vnd.apple.mpegurl",
            },
          }),
        );
      }

      const segments = parseHlsSegmentUrls(text, playlistUrl).slice(0, MAX_HLS_SEGMENTS);
      let bytes = 0;
      let saved = 0;
      for (const seg of segments) {
        if (!seg.startsWith(window.location.origin)) continue;
        if (bytes >= MAX_OFFLINE_BYTES) break;
        try {
          const segRes = await fetch(seg, { credentials: "same-origin", cache: "no-store" });
          if (!segRes.ok) continue;
          const sl = Number(segRes.headers.get("content-length") || 0);
          if (Number.isFinite(sl) && sl > 0) bytes += sl;
          await putResponse(cache, seg, segRes);
          saved += 1;
        } catch {
          /* skip segment */
        }
      }
      if (saved === 0) {
        return {
          ok: false,
          reason:
            "Сегменты потока недоступны для офлайн-сохранения (CORS/CDN).",
        };
      }
    } else {
      await putResponse(cache, url, res);
    }

    writeOfflineMeta({
      slug: opts.slug,
      episode: opts.episode,
      title: opts.title,
      url,
      savedAt: Date.now(),
    });
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg === "too_large") {
      return { ok: false, reason: "Файл слишком большой для офлайн-сохранения." };
    }
    return {
      ok: false,
      reason:
        "Не удалось сохранить. Источник, скорее всего, блокирует кэширование (CORS/CDN).",
    };
  }
}

export async function removeEpisodeOffline(
  slug: string,
  episode: number,
): Promise<void> {
  const meta = readOfflineMeta(slug, episode);
  clearOfflineMeta(slug, episode);
  if (!meta || typeof window === "undefined" || !("caches" in window)) return;
  try {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    await cache.delete(meta.url);
  } catch {
    /* ignore */
  }
}

const OFFLINE_META_PREFIX = "chetmedia-offline-meta:";
/** Auto-expire offline episodes after 14 days. */
const OFFLINE_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_OFFLINE_EPISODES = 8;

export function listOfflineMetas(): OfflineEpisodeMeta[] {
  if (typeof window === "undefined") return [];
  const out: OfflineEpisodeMeta[] = [];
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key?.startsWith(OFFLINE_META_PREFIX)) continue;
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw) as OfflineEpisodeMeta;
      if (parsed?.slug && parsed.episode) out.push(parsed);
    }
  } catch {
    /* ignore */
  }
  return out;
}

/** Drop expired / excess offline episodes (oldest first). */
export async function cleanupOfflineQueue(): Promise<number> {
  if (typeof window === "undefined") return 0;
  const now = Date.now();
  const all = listOfflineMetas().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  let removed = 0;
  for (const meta of all) {
    const expired = !meta.savedAt || now - meta.savedAt > OFFLINE_TTL_MS;
    if (expired) {
      await removeEpisodeOffline(meta.slug, meta.episode);
      removed += 1;
    }
  }
  const remaining = listOfflineMetas().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
  while (remaining.length > MAX_OFFLINE_EPISODES) {
    const oldest = remaining.shift();
    if (!oldest) break;
    await removeEpisodeOffline(oldest.slug, oldest.episode);
    removed += 1;
  }
  return removed;
}

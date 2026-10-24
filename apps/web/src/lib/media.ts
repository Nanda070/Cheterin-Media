const ANILIBRIA_CDN = process.env.NEXT_PUBLIC_ANILIBRIA_CDN || "https://aniliberty.top";

/**
 * shikimori.one is unreachable from some networks while the mirror serves the
 * same /system/* images. Override with NEXT_PUBLIC_SHIKIMORI_IMG_HOST
 * (set it to "shikimori.one" to disable the swap).
 */
const SHIKIMORI_IMG_HOST = process.env.NEXT_PUBLIC_SHIKIMORI_IMG_HOST || "shikimori.io";

/**
 * aniliberty.top / anilibria.top answer image requests with a 32-byte "queue accepted"
 * stub instead of the jpeg (intermittently); cdn.anilibria.top serves the real file. Set
 * NEXT_PUBLIC_ANILIBRIA_IMG_HOST="aniliberty.top" to disable the swap.
 */
const ANILIBRIA_IMG_HOST = process.env.NEXT_PUBLIC_ANILIBRIA_IMG_HOST || "cdn.anilibria.top";

/** Point poster URLs at hosts that actually serve the image bytes. */
export function posterSrc(url?: string | null): string | undefined {
  if (!url) return undefined;
  return url
    .replace(/^https?:\/\/shikimori\.one(?=\/)/i, `https://${SHIKIMORI_IMG_HOST}`)
    .replace(/^https?:\/\/aniliberty\.top(?=\/)/i, `https://${ANILIBRIA_IMG_HOST}`);
}

/** Absolute Aniliberty CDN URL for posters / episode previews. */
export function ensureAbsolutePoster(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return posterSrc(url) ?? url;
  if (url.startsWith("//")) return posterSrc(`https:${url}`) ?? `https:${url}`;
  if (url.startsWith("/")) return `${ANILIBRIA_CDN}${url}`;
  return `${ANILIBRIA_CDN}/${url}`;
}

/**
 * Prefer full-size Aniliberty art over thumbnail variants.
 * Thumbnails use a separate hashed filename or `__…` suffix — we cannot
 * reconstruct src from thumb alone, so callers should pass poster.src /
 * preview.src from the API. This still strips obvious /small/ path junk.
 */
export function preferFullSizePoster(url?: string | null): string | null {
  const absolute = ensureAbsolutePoster(url);
  if (!absolute) return null;
  return absolute
    .replace(/\/small\//gi, "/")
    .replace(/\/thumbnails?\//gi, "/")
    .replace(/\/thumbs?\//gi, "/");
}

/** Browser-safe HLS URL via same-origin proxy (fixes CORS). */
export function proxiedHlsUrl(hlsUrl: string) {
  if (!hlsUrl) return hlsUrl;
  if (hlsUrl.startsWith("/api/proxy/hls")) return hlsUrl;
  return `/api/proxy/hls?url=${encodeURIComponent(hlsUrl)}`;
}

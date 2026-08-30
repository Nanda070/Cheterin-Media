const ANILIBRIA_CDN = process.env.NEXT_PUBLIC_ANILIBRIA_CDN || "https://aniliberty.top";

/** Absolute Aniliberty CDN URL for posters / episode previews. */
export function ensureAbsolutePoster(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  if (url.startsWith("//")) return `https:${url}`;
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

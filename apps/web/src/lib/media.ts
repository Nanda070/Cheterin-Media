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

/** Hosts whose posters are often hotlink-blocked in the browser. */
function isAdultCdnImageHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return (
    h === "hentaimama.io" ||
    h.endsWith(".hentaimama.io") ||
    h === "i0.wp.com" ||
    h === "i1.wp.com" ||
    h === "i2.wp.com" ||
    h.endsWith(".wp.com") ||
    h.endsWith("hanime.tv") ||
    h.endsWith("hanime-cdn.com") ||
    h.endsWith("nscdn.ml") ||
    h.endsWith("htv-services.com") ||
    h.endsWith("highwinds-cdn.com")
  );
}

/**
 * Same-origin proxy for HentaiMama / hanime posters (hotlink + referrer).
 * AniLibria / other catalog URLs are returned unchanged so anime posters keep working.
 * Data-URI placeholders are dropped (lazyload 1×1 GIFs).
 */
export function proxiedAdultImageUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (!trimmed || /^data:/i.test(trimmed)) return null;
  if (trimmed.startsWith("/api/proxy/adult-image")) return trimmed;
  try {
    const absolute = trimmed.startsWith("//") ? `https:${trimmed}` : trimmed;
    const parsed = new URL(absolute);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!isAdultCdnImageHost(parsed.hostname)) return trimmed;
    if (parsed.protocol === "http:") parsed.protocol = "https:";
    return `/api/proxy/adult-image?url=${encodeURIComponent(parsed.toString())}`;
  } catch {
    return trimmed.startsWith("/") ? trimmed : null;
  }
}

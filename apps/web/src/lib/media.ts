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

/**
 * Those swaps are not enough: BunnyCDN edges of every AniLibria host can serve
 * (and cache for 7 days) the stub, so which host works depends on the
 * visitor's edge. Render AniLibria images through our validating relay
 * (`/api/img/al/…`). Set NEXT_PUBLIC_ANILIBRIA_IMG_PROXY="0" to disable.
 */
const ANILIBRIA_IMG_PROXY = process.env.NEXT_PUBLIC_ANILIBRIA_IMG_PROXY !== "0";
const ANILIBRIA_HOST_RE =
  /^https?:\/\/(?:cdn\.)?(?:anilibria|aniliberty)\.top(\/storage\/[A-Za-z0-9._/-]+\.(?:jpe?g|png|webp))(?:[?#].*)?$/i;

/** Host swaps only — keeps an absolute URL (safe to persist / use in meta). */
function canonicalPosterUrl(url: string): string {
  return url
    .replace(/^https?:\/\/shikimori\.one(?=\/)/i, `https://${SHIKIMORI_IMG_HOST}`)
    .replace(/^https?:\/\/aniliberty\.top(?=\/)/i, `https://${ANILIBRIA_IMG_HOST}`);
}

/**
 * Point poster URLs at something that actually serves the image bytes (for rendering).
 * `malId` lets the relay fall back to the Shikimori poster.
 */
export function posterSrc(
  url?: string | null,
  opts?: { malId?: string | number | null },
): string | undefined {
  if (!url) return undefined;
  if (ANILIBRIA_IMG_PROXY) {
    const m = url.match(ANILIBRIA_HOST_RE);
    if (m && !m[1]!.includes("..")) {
      const mal = opts?.malId != null ? String(opts.malId).trim() : "";
      return `/api/img/al${m[1]}${/^\d+$/.test(mal) ? `?mal=${mal}` : ""}`;
    }
  }
  return canonicalPosterUrl(url);
}

/**
 * Browser-side last resort for AniLibria art: the origin serves real bytes to
 * residential IPs even when it stubs our VPS. Undefined for other hosts.
 */
export function anilibriaDirectFallback(url?: string | null): string | undefined {
  if (!url) return undefined;
  const m = url.match(ANILIBRIA_HOST_RE);
  return m && !m[1]!.includes("..") ? `https://aniliberty.top${m[1]}?direct=1` : undefined;
}

/** Absolute Aniliberty CDN URL for posters / episode previews. */
export function ensureAbsolutePoster(url?: string | null): string | null {
  if (!url) return null;
  if (url.startsWith("http://") || url.startsWith("https://")) return canonicalPosterUrl(url);
  if (url.startsWith("//")) return canonicalPosterUrl(`https:${url}`);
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

/**
 * Single policy surface for `/api/proxy/hls`.
 * Exact hostname allowlist (apex or subdomain of listed bases only),
 * private-IP / DNS checks, size + Content-Type gates.
 */

import dns from "node:dns/promises";
import net from "node:net";

/** Base domains: host must equal base or end with `.${base}` (blocks evilkodik.info). */
export const HLS_ALLOWED_HOST_SUFFIXES = [
  // AniLibria / Aniliberty CDN
  "libria.fun",
  "anilibria.tv",
  "anilibria.top",
  "aniliberty.top",
  // AnimeVost progressive MP4
  "animetop.info",
  "animevost.org",
  // Kodik CDN / player storage
  "kodik-storage.com",
  "kodik.info",
  "kodik.biz",
  "kodikplayer.com",
  "kodik-cdn.com",
  "aniqit.com",
  "solodcdn.com",
  // Collaps / Alloha related CDNs (resolved stream hosts)
  "bhcesh.me",
  "luxembd.ws",
  "alloha.tv",
  "apbugall.org",
  "videocdn.tv",
  "videocdn.club",
  "cdnfilms.net",
  "svetacdn.in",
  "svetacdn.org",
] as const;

export const HLS_MAX_PLAYLIST_BYTES = 2 * 1024 * 1024; // 2 MiB
export const HLS_MAX_SEGMENT_BYTES = 48 * 1024 * 1024; // 48 MiB (MP4 / large ts)

/** Per-IP sliding window — enough for one active HLS viewer + scrub. */
export const HLS_RATE_LIMIT = { max: 240, windowMs: 60_000 } as const;

const PLAYLIST_CONTENT_TYPES = [
  "application/vnd.apple.mpegurl",
  "application/x-mpegurl",
  "audio/mpegurl",
  "audio/x-mpegurl",
  "application/mpegurl",
  "text/plain",
  "application/octet-stream",
];

const SEGMENT_CONTENT_TYPES = [
  "video/mp2t",
  "video/mp4",
  "video/webm",
  "video/iso.segment",
  "audio/mp4",
  "audio/aac",
  "audio/mpeg",
  "audio/mp2t",
  "application/octet-stream",
  "binary/octet-stream",
  "application/mp4",
];

const DEFAULT_UPSTREAM_HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
  Accept: "*/*",
};

/** Path fragments that typically belong to ad/preroll CDNs — drop from rewritten playlists. */
export const HLS_AD_PATH_RE =
  /(?:^|\/)(?:ads?|advert|advertisement|preroll|midroll|postroll|vast|vmap|promo|banner|tracker)(?:\/|$)/i;

export function hostAllowed(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/\.$/, "");
  if (!h || h.includes(":") || net.isIP(h)) return false;
  return HLS_ALLOWED_HOST_SUFFIXES.some(
    (base) => h === base || h.endsWith(`.${base}`),
  );
}

export function isPrivateOrLocalIp(ip: string): boolean {
  const v = ip.trim().toLowerCase();
  if (!v) return true;

  // IPv4-mapped IPv6 → recurse on the embedded IPv4
  if (v.startsWith("::ffff:")) {
    return isPrivateOrLocalIp(v.slice(7));
  }

  if (net.isIPv4(v)) {
    const parts = v.split(".").map((x) => Number(x));
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / AWS metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
    return false;
  }

  if (net.isIPv6(v)) {
    if (v === "::1" || v === "::") return true;
    // Unique local fc00::/7, link-local fe80::/10
    if (v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb")) {
      return true;
    }
    return false;
  }

  return true;
}

export type HlsUrlCheck =
  | { ok: true; url: URL }
  | { ok: false; reason: "bad_url" | "private_ip" | "dns_failed" };

/** Hostname allowlist + protocol + ad-path (no DNS yet). */
export function parseAllowedHlsUrl(raw: string): HlsUrlCheck {
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") {
      return { ok: false, reason: "bad_url" };
    }
    if (u.username || u.password) return { ok: false, reason: "bad_url" };
    if (HLS_AD_PATH_RE.test(u.pathname)) return { ok: false, reason: "bad_url" };

    const host = u.hostname.toLowerCase().replace(/\.$/, "");
    if (net.isIP(host)) {
      if (isPrivateOrLocalIp(host)) return { ok: false, reason: "private_ip" };
      // Bare public IPs are not on the CDN allowlist
      return { ok: false, reason: "bad_url" };
    }
    if (!hostAllowed(host)) return { ok: false, reason: "bad_url" };
    return { ok: true, url: u };
  } catch {
    return { ok: false, reason: "bad_url" };
  }
}

/** Resolve DNS and reject private / loopback / link-local answers (DNS-rebinding soft guard). */
export async function assertResolvedPublic(hostname: string): Promise<HlsUrlCheck> {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (net.isIP(host)) {
    return isPrivateOrLocalIp(host)
      ? { ok: false, reason: "private_ip" }
      : { ok: false, reason: "bad_url" };
  }
  try {
    const records = await dns.lookup(host, { all: true, verbatim: true });
    if (!records.length) return { ok: false, reason: "dns_failed" };
    for (const r of records) {
      if (isPrivateOrLocalIp(r.address)) {
        return { ok: false, reason: "private_ip" };
      }
    }
    return { ok: true, url: new URL(`https://${host}/`) };
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
}

export function upstreamHeadersFor(hostname: string): Record<string, string> {
  const h = hostname.toLowerCase();
  const headers = { ...DEFAULT_UPSTREAM_HEADERS };
  if (hostMatchesBase(h, "animetop.info") || hostMatchesBase(h, "animevost.org")) {
    headers.Referer = "https://animevost.org/";
    headers.Origin = "https://animevost.org";
  } else if (
    hostMatchesBase(h, "kodik-storage.com") ||
    hostMatchesBase(h, "kodik.info") ||
    hostMatchesBase(h, "kodik.biz") ||
    hostMatchesBase(h, "kodikplayer.com") ||
    hostMatchesBase(h, "kodik-cdn.com") ||
    hostMatchesBase(h, "aniqit.com") ||
    hostMatchesBase(h, "solodcdn.com")
  ) {
    headers.Referer = "https://kodikplayer.com/";
    headers.Origin = "https://kodikplayer.com";
  } else if (hostMatchesBase(h, "bhcesh.me") || hostMatchesBase(h, "luxembd.ws")) {
    headers.Referer = "https://kinokrad.my/";
    headers.Origin = "https://kinokrad.my";
  } else if (
    hostMatchesBase(h, "alloha.tv") ||
    hostMatchesBase(h, "apbugall.org") ||
    hostMatchesBase(h, "videocdn.tv") ||
    hostMatchesBase(h, "videocdn.club") ||
    hostMatchesBase(h, "cdnfilms.net") ||
    hostMatchesBase(h, "svetacdn.in") ||
    hostMatchesBase(h, "svetacdn.org")
  ) {
    headers.Referer = "https://alloha.tv/";
    headers.Origin = "https://alloha.tv";
  } else {
    headers.Referer = "https://anilibria.top/";
    headers.Origin = "https://anilibria.top";
  }
  return headers;
}

function hostMatchesBase(hostname: string, base: string): boolean {
  return hostname === base || hostname.endsWith(`.${base}`);
}

export function looksLikePlaylist(raw: string, contentType: string): boolean {
  const path = raw.split("?")[0].toLowerCase();
  const ct = contentType.toLowerCase();
  return (
    path.endsWith(".m3u8") ||
    ct.includes("mpegurl") ||
    ct.includes("m3u8")
  );
}

function normalizeContentType(contentType: string): string {
  return contentType.split(";")[0]?.trim().toLowerCase() || "";
}

export function playlistContentTypeAllowed(contentType: string): boolean {
  const ct = normalizeContentType(contentType);
  if (!ct) return true; // some CDNs omit type for m3u8 paths
  return PLAYLIST_CONTENT_TYPES.some((a) => ct === a);
}

export function segmentContentTypeAllowed(contentType: string): boolean {
  const ct = normalizeContentType(contentType);
  if (!ct) return true; // CDNs often omit; path already gated via playlist rewrite
  if (ct.includes("mpegurl") || ct.includes("m3u8")) return false;
  if (ct.startsWith("text/html") || ct.startsWith("application/json") || ct.startsWith("image/")) {
    return false;
  }
  return SEGMENT_CONTENT_TYPES.some((a) => ct === a || ct.startsWith(`${a}+`));
}

export function contentLengthWithinLimit(
  contentLengthHeader: string | null,
  maxBytes: number,
): boolean {
  if (!contentLengthHeader) return true;
  const n = Number(contentLengthHeader);
  if (!Number.isFinite(n) || n < 0) return false;
  return n <= maxBytes;
}

/** Read a Response body with a hard byte cap (playlists). */
export async function readBodyLimited(
  res: Response,
  maxBytes: number,
): Promise<{ ok: true; text: string } | { ok: false }> {
  const len = res.headers.get("content-length");
  if (!contentLengthWithinLimit(len, maxBytes)) return { ok: false };

  const reader = res.body?.getReader();
  if (!reader) {
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) return { ok: false };
    return { ok: true, text: buf.toString("utf8") };
  }

  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      try {
        await reader.cancel();
      } catch {
        /* ignore */
      }
      return { ok: false };
    }
    chunks.push(value);
  }
  return { ok: true, text: Buffer.concat(chunks).toString("utf8") };
}

/**
 * Stream upstream body while enforcing max bytes.
 * If Content-Length is present and over limit, returns null without reading.
 */
export function limitedBodyStream(
  upstream: Response,
  maxBytes: number,
): ReadableStream<Uint8Array> | null {
  if (!contentLengthWithinLimit(upstream.headers.get("content-length"), maxBytes)) {
    return null;
  }
  const src = upstream.body;
  if (!src) return null;

  let total = 0;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      const reader = src.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          total += value.byteLength;
          if (total > maxBytes) {
            controller.error(new Error("body_too_large"));
            try {
              await reader.cancel();
            } catch {
              /* ignore */
            }
            return;
          }
          controller.enqueue(value);
        }
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
    cancel() {
      void src.cancel();
    },
  });
}

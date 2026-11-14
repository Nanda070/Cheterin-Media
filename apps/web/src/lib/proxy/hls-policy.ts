/**
 * Single policy surface for `/api/proxy/hls`.
 * Exact hostname allowlist (apex or subdomain of listed bases only),
 * private-IP / DNS checks, size + Content-Type gates.
 */

import type { LookupAddress } from "node:dns";
import dns from "node:dns/promises";
import net from "node:net";
import type { LookupFunction } from "node:net";
import { Agent, fetch as undiciFetch } from "undici";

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

export type HlsResolvedAddress = { address: string; family: 4 | 6 };

export type HlsResolveResult =
  | { ok: true; hostname: string; addresses: HlsResolvedAddress[] }
  | { ok: false; reason: "bad_url" | "private_ip" | "dns_failed" };

export type HlsDnsLookup = (hostname: string) => Promise<HlsResolvedAddress[]>;

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function defaultDnsLookup(hostname: string): Promise<HlsResolvedAddress[]> {
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  return records.map((r) => ({
    address: r.address,
    family: (r.family === 6 ? 6 : 4) as 4 | 6,
  }));
}

/**
 * Resolve hostname once and reject private / loopback / link-local answers.
 * Callers must connect via {@link fetchPinnedOnce} / {@link fetchHlsUpstream}
 * so undici does not re-resolve (DNS TOCTOU / rebinding).
 */
export async function resolveHlsHost(
  hostname: string,
  lookup: HlsDnsLookup = defaultDnsLookup,
): Promise<HlsResolveResult> {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  if (net.isIP(host)) {
    return isPrivateOrLocalIp(host)
      ? { ok: false, reason: "private_ip" }
      : { ok: false, reason: "bad_url" };
  }
  if (!host || host.includes(":")) return { ok: false, reason: "bad_url" };
  try {
    const records = await lookup(host);
    if (!records.length) return { ok: false, reason: "dns_failed" };
    for (const r of records) {
      if (isPrivateOrLocalIp(r.address)) {
        return { ok: false, reason: "private_ip" };
      }
    }
    return { ok: true, hostname: host, addresses: records };
  } catch {
    return { ok: false, reason: "dns_failed" };
  }
}

/** Soft guard used by older callers — prefer {@link resolveHlsHost}. */
export async function assertResolvedPublic(hostname: string): Promise<HlsUrlCheck> {
  const r = await resolveHlsHost(hostname);
  if (!r.ok) return { ok: false, reason: r.reason };
  return { ok: true, url: new URL(`https://${r.hostname}/`) };
}

/** Prefer IPv4 when the resolver returned both (CDN common case). */
export function pickPinnedAddress(addresses: HlsResolvedAddress[]): HlsResolvedAddress {
  if (!addresses.length) {
    throw new Error("no_addresses");
  }
  return addresses.find((a) => a.family === 4) ?? addresses[0]!;
}

/**
 * undici `connect.lookup` that always returns the pre-verified address
 * (no second DNS round-trip).
 * Node/undici often call with `{ all: true }` → callback(err, addresses[]).
 * Also handles `(hostname, cb)` and `(hostname, options, cb)`.
 */
export function createPinnedLookup(
  addresses: HlsResolvedAddress[],
): LookupFunction {
  const pinned = pickPinnedAddress(addresses);
  const lookup: LookupFunction = (_hostname, options, callback) => {
    const opts =
      typeof options === "function"
        ? undefined
        : (options as { all?: boolean } | undefined);
    const cb = typeof options === "function" ? options : callback;
    if (typeof cb !== "function") {
      throw new Error("pinned_lookup_no_callback");
    }
    if (opts?.all) {
      (
        cb as (
          err: NodeJS.ErrnoException | null,
          addresses: LookupAddress[],
        ) => void
      )(null, [{ address: pinned.address, family: pinned.family }]);
      return;
    }
    (
      cb as (
        err: NodeJS.ErrnoException | null,
        address: string,
        family: number,
      ) => void
    )(null, pinned.address, pinned.family);
  };
  return lookup;
}

export type HlsPinnedFetchOnce = (
  url: URL,
  opts: {
    headers: Record<string, string>;
    signal?: AbortSignal;
    addresses: HlsResolvedAddress[];
  },
) => Promise<Response>;

function closeDispatcherQuiet(dispatcher: Agent): void {
  void dispatcher.close().catch(() => {
    /* ignore — already closed / destroyed */
  });
}

/**
 * Keep the undici Agent alive until the response body is fully consumed or
 * cancelled. Awaiting `Agent.close()` before the body is read deadlocks large
 * HLS segment streams (close waits for in-flight body; caller waits for close).
 */
function responseWithDispatcherLifetime(
  res: Awaited<ReturnType<typeof undiciFetch>>,
  dispatcher: Agent,
): Response {
  const upstreamBody = res.body;
  if (!upstreamBody) {
    closeDispatcherQuiet(dispatcher);
    return res as unknown as Response;
  }

  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    closeDispatcherQuiet(dispatcher);
  };

  // start() runs during construction and locks upstream via getReader();
  // cancel() must use that reader (not upstreamBody.cancel) or Node throws
  // ERR_INVALID_STATE: ReadableStream is locked.
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      reader = upstreamBody.getReader();
      return (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) controller.enqueue(value);
          }
          controller.close();
        } catch (e) {
          controller.error(e);
        } finally {
          settle();
        }
      })();
    },
    cancel(reason) {
      const r = reader;
      if (r) {
        return r.cancel(reason).finally(settle);
      }
      settle();
      return undefined;
    },
  });

  return new Response(stream, {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers as HeadersInit,
  });
}

/**
 * GET `url` while connecting only to a previously verified IP.
 * Logical Host / SNI stay on the original hostname (URL is unchanged);
 * undici's custom lookup returns the pinned address.
 * Never auto-follows redirects (`redirect: "manual"`).
 */
export async function fetchPinnedOnce(
  url: URL,
  opts: {
    headers: Record<string, string>;
    signal?: AbortSignal;
    addresses: HlsResolvedAddress[];
  },
): Promise<Response> {
  const dispatcher = new Agent({
    connect: {
      lookup: createPinnedLookup(opts.addresses),
    },
  });
  try {
    const headers: Record<string, string> = {
      ...opts.headers,
      // Explicit Host so IP-level connect still sends the CDN hostname.
      Host: url.host,
    };
    const res = await undiciFetch(url.href, {
      method: "GET",
      headers,
      dispatcher,
      redirect: "manual",
      signal: opts.signal,
    });
    return responseWithDispatcherLifetime(res, dispatcher);
  } catch (e) {
    closeDispatcherQuiet(dispatcher);
    throw e;
  }
}

export type HlsUpstreamResult =
  | { ok: true; response: Response; finalUrl: string }
  | { ok: false; reason: string };

/**
 * Resolve once → pin-connect → optional single allowlisted redirect hop
 * (re-resolve + re-pin on the Location host; never blind auto-follow).
 */
export async function fetchHlsUpstream(
  target: URL,
  opts: {
    range?: string | null;
    signal?: AbortSignal;
    /** Default 1 — one hop only. */
    maxRedirects?: number;
    resolve?: typeof resolveHlsHost;
    fetchOnce?: HlsPinnedFetchOnce;
  } = {},
): Promise<HlsUpstreamResult> {
  const resolve = opts.resolve ?? resolveHlsHost;
  const fetchOnce = opts.fetchOnce ?? fetchPinnedOnce;
  let redirectsLeft = opts.maxRedirects ?? 1;
  let current = target;

  for (;;) {
    const parsed = parseAllowedHlsUrl(current.href);
    if (!parsed.ok) return { ok: false, reason: parsed.reason };

    const resolved = await resolve(parsed.url.hostname);
    if (!resolved.ok) return { ok: false, reason: resolved.reason };

    const headers = upstreamHeadersFor(parsed.url.hostname);
    if (opts.range) headers.Range = opts.range;

    const response = await fetchOnce(parsed.url, {
      headers,
      signal: opts.signal,
      addresses: resolved.addresses,
    });

    if (REDIRECT_STATUSES.has(response.status)) {
      if (redirectsLeft <= 0) {
        try {
          await response.body?.cancel();
        } catch {
          /* ignore */
        }
        return { ok: false, reason: "upstream_redirect" };
      }
      const loc = response.headers.get("location");
      try {
        await response.body?.cancel();
      } catch {
        /* ignore */
      }
      if (!loc) return { ok: false, reason: "upstream_redirect" };
      let next: URL;
      try {
        next = new URL(loc, current);
      } catch {
        return { ok: false, reason: "upstream_redirect" };
      }
      current = next;
      redirectsLeft -= 1;
      continue;
    }

    return { ok: true, response, finalUrl: current.href };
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

/**
 * Segment Content-Type gate (fail-closed).
 * Empty / missing CT is rejected — do not relay opaque bodies as media.
 * Non-AV types (HTML/JSON/images/playlists) are rejected; allowlisted AV /
 * octet-stream types pass (CDNs often use `application/octet-stream` for .ts).
 */
export function segmentContentTypeAllowed(contentType: string): boolean {
  const ct = normalizeContentType(contentType);
  if (!ct) return false;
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
  // cancel() must go through the reader start() holds — src.cancel() on a
  // locked stream rejects (ERR_INVALID_STATE) and leaves upstream downloading.
  let reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      reader = src.getReader();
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
    cancel(reason) {
      return reader?.cancel(reason).catch(() => {});
    },
  });
}

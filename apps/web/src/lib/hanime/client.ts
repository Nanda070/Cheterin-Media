/**
 * Server-only client for the ChetMedia hanime bridge (services/hanime).
 * Never call hanime.tv from the browser — use this + adult gate on pages/APIs.
 *
 * Part of the unified `/hentai` catalog (AL adult titles + HentaiMama when up).
 * Same `adultContent` / `canViewAdult` gate as AniLibria hentai.
 *
 * HANIME_API_URL is a **runtime** server env (not NEXT_PUBLIC). Under systemd it
 * must come from EnvironmentFile=…/.env.local (or the process env). Default:
 * http://127.0.0.1:5060. Do not wrap the value in quotes in .env.local — systemd
 * EnvironmentFile keeps the quotes as part of the value.
 *
 * Loopback URLs use node:http — undici/fetch treats port **5060** (SIP) as a
 * forbidden port, so `fetch("http://127.0.0.1:5060/…")` always fails with
 * `fetch failed` / cause `bad port` even when curl and the bridge are healthy.
 */

import http from "node:http";
import https from "node:https";

const DEFAULT_HANIME_API_URL = "http://127.0.0.1:5060";
const HEALTH_TIMEOUT_MS = 2500;
const FETCH_TIMEOUT_MS = 12_000;

export type HanimeTimeWindow =
  | "day"
  | "week"
  | "month"
  | "3_month"
  | "6_month"
  | "year";

export type HanimeCard = {
  id: string | number;
  name: string;
  slug: string;
  cover_url?: string | null;
  views?: number | null;
  link?: string;
};

export type HanimeStream = {
  width: number;
  height: number;
  size_mbs?: number | null;
  url: string;
  kind?: "mp4" | "hls";
};

export type HanimeTag = {
  name: string;
  link?: string;
};

export type HanimeVideo = {
  id: string | number;
  name: string;
  slug: string;
  description?: string | null;
  poster_url?: string | null;
  cover_url?: string | null;
  views?: number | null;
  streams: HanimeStream[];
  stream_error?: string | null;
  tags: HanimeTag[];
  episodes: HanimeCard[];
};

export type HanimeTagMeta = {
  id?: string | number;
  text: string;
  url?: string;
};

export type HanimeBridgeStatus = {
  baseUrl: string;
  healthy: boolean;
  catalogSize: number | null;
  error: string | null;
  /** Stream probe: true when HentaiMama (or legacy guest) streams resolve. */
  streamsOk: boolean | null;
  /** Bridge parser id, e.g. hentaimama. */
  catalogSource: string | null;
};

/** Strip systemd EnvironmentFile quotes / whitespace; bracket access avoids build-time inlining. */
function readRuntimeEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (raw == null) return undefined;
  const trimmed = String(raw).trim();
  if (!trimmed) return undefined;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim() || undefined;
  }
  return trimmed;
}

function isLoopbackHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return h === "localhost" || h === "127.0.0.1" || h === "::1";
}

/** Prefer IPv4 loopback — Node may resolve `localhost` to ::1 while the bridge binds 127.0.0.1. */
function normalizeLoopbackBaseUrl(base: string): string {
  try {
    const u = new URL(base);
    if (isLoopbackHostname(u.hostname) && u.hostname.toLowerCase() !== "127.0.0.1") {
      u.hostname = "127.0.0.1";
    }
    return u.toString().replace(/\/$/, "");
  } catch {
    return base.replace(/\/$/, "");
  }
}

/** Resolve bridge base URL at call time (runtime env / systemd EnvironmentFile). */
export function getHanimeApiBaseUrl(): string {
  return normalizeLoopbackBaseUrl(
    readRuntimeEnv("HANIME_API_URL") || DEFAULT_HANIME_API_URL,
  );
}

/** Undici often only says "fetch failed"; the useful bit is err.cause (ECONNREFUSED, etc.). */
export function formatErrorCause(err: unknown): string {
  const parts: string[] = [];
  let cur: unknown = err;
  for (let depth = 0; cur != null && depth < 6; depth++) {
    if (cur instanceof Error) {
      const code =
        typeof (cur as NodeJS.ErrnoException).code === "string"
          ? (cur as NodeJS.ErrnoException).code
          : undefined;
      const msg = (cur.message || cur.name || "").trim();
      if (code && msg && !msg.includes(code)) {
        parts.push(`${msg} [${code}]`);
      } else if (msg) {
        parts.push(msg);
      } else if (code) {
        parts.push(code);
      }
      cur = cur.cause;
      continue;
    }
    if (typeof cur === "object" && cur !== null) {
      const o = cur as { code?: unknown; message?: unknown; errno?: unknown };
      const code = typeof o.code === "string" ? o.code : undefined;
      const msg = typeof o.message === "string" ? o.message : undefined;
      if (code || msg) {
        parts.push(code && msg && !msg.includes(code) ? `${msg} [${code}]` : code || msg || "");
      } else {
        parts.push(String(cur));
      }
      break;
    }
    parts.push(String(cur));
    break;
  }
  const unique = [...new Set(parts.map((p) => p.trim()).filter(Boolean))];
  return unique.join(" → ") || "unknown error";
}

function logHanimeError(context: string, err: unknown, baseUrl: string) {
  console.error(`[hanime] ${context} base=${baseUrl}: ${formatErrorCause(err)}`);
}

type HttpResult = {
  ok: boolean;
  status: number;
  body: string;
  json: <T>() => Promise<T>;
};

/**
 * Direct TCP via node:http. Required for HANIME on :5060 — undici blocks that
 * port (Fetch "bad port" / SIP), so global `fetch` can never reach the bridge.
 */
export function localhostRequest(
  url: string,
  opts?: { timeoutMs?: number; method?: string },
): Promise<HttpResult> {
  const parsed = new URL(url);
  if (!isLoopbackHostname(parsed.hostname)) {
    return Promise.reject(
      new Error(`localhostRequest only for loopback hosts, got ${parsed.hostname}`),
    );
  }
  // Force IPv4 literal — bridge binds HOST=127.0.0.1, not ::1.
  if (parsed.hostname.toLowerCase() !== "127.0.0.1") {
    parsed.hostname = "127.0.0.1";
  }

  const lib = parsed.protocol === "https:" ? https : http;
  const timeoutMs = opts?.timeoutMs ?? FETCH_TIMEOUT_MS;
  const method = opts?.method ?? "GET";
  const port =
    parsed.port ||
    (parsed.protocol === "https:" ? "443" : "80");

  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: "127.0.0.1",
        port,
        path: `${parsed.pathname}${parsed.search}`,
        method,
        headers: { Accept: "application/json", Connection: "close" },
        family: 4,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer | string) => {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        });
        res.on("end", () => {
          const body = Buffer.concat(chunks).toString("utf8");
          const status = res.statusCode ?? 0;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            body,
            json: async <T>() => JSON.parse(body) as T,
          });
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(
        Object.assign(new Error(`timeout after ${timeoutMs}ms`), {
          code: "ETIMEDOUT",
        }),
      );
    });
    req.on("error", reject);
    req.end();
  });
}

async function remoteFetch(
  url: string,
  opts?: { timeoutMs?: number; cache?: RequestCache; revalidate?: number },
): Promise<HttpResult> {
  const timeoutMs = opts?.timeoutMs ?? FETCH_TIMEOUT_MS;
  const init: RequestInit & { next?: { revalidate?: number } } = {
    signal: AbortSignal.timeout(timeoutMs),
  };
  if (opts?.cache) {
    init.cache = opts.cache;
  } else if (opts?.revalidate != null) {
    init.next = { revalidate: opts.revalidate };
  } else {
    init.cache = "no-store";
  }
  const res = await fetch(url, init);
  const body = await res.text();
  return {
    ok: res.ok,
    status: res.status,
    body,
    json: async <T>() => JSON.parse(body) as T,
  };
}

async function hanimeRequest(
  url: string,
  opts?: { timeoutMs?: number; cache?: RequestCache; revalidate?: number },
): Promise<HttpResult> {
  let hostname = "";
  try {
    hostname = new URL(url).hostname;
  } catch {
    /* fall through to remoteFetch */
  }
  if (hostname && isLoopbackHostname(hostname)) {
    return localhostRequest(url, { timeoutMs: opts?.timeoutMs });
  }
  return remoteFetch(url, opts);
}

type FetchOk<T> = { ok: true; data: T };
type FetchFail = { ok: false; error: string; status?: number };
type FetchOutcome<T> = FetchOk<T> | FetchFail;

async function hanimeFetchJson<T>(
  path: string,
  opts?: { timeoutMs?: number; cache?: RequestCache; revalidate?: number },
): Promise<FetchOutcome<T>> {
  const baseUrl = getHanimeApiBaseUrl();
  const url = `${baseUrl}${path}`;
  try {
    const res = await hanimeRequest(url, opts);
    if (!res.ok) {
      const error = `HTTP ${res.status} ${path}`;
      logHanimeError(error, new Error(error), baseUrl);
      return { ok: false, error, status: res.status };
    }
    try {
      return { ok: true, data: (await res.json()) as T };
    } catch (err) {
      const error = `invalid JSON ${path}: ${formatErrorCause(err)}`;
      logHanimeError(error, err, baseUrl);
      return { ok: false, error };
    }
  } catch (err) {
    const error = formatErrorCause(err);
    logHanimeError(`fetch ${path}`, err, baseUrl);
    return { ok: false, error };
  }
}

/**
 * Soft probe — false only when the bridge is clearly unreachable / unhealthy.
 * Flaky health must not block list/search; callers should still try those.
 */
export async function checkHanimeHealth(): Promise<boolean> {
  const status = await probeHanimeBridge();
  return status.healthy;
}

function parseStreamsOk(data: { streams?: unknown } | null | undefined): boolean | null {
  if (!data || typeof data !== "object") return null;
  if (data.streams === "ok") return true;
  if (data.streams === "blocked") return false;
  return null;
}

/** Health + diagnostics for logs / admin UI. */
export async function probeHanimeBridge(): Promise<HanimeBridgeStatus> {
  const baseUrl = getHanimeApiBaseUrl();
  try {
    const res = await hanimeRequest(`${baseUrl}/health`, {
      timeoutMs: HEALTH_TIMEOUT_MS,
      cache: "no-store",
    });
    if (!res.ok) {
      const error = `health HTTP ${res.status}`;
      logHanimeError(error, new Error(error), baseUrl);
      return {
        baseUrl,
        healthy: false,
        catalogSize: null,
        error,
        streamsOk: null,
        catalogSource: null,
      };
    }
    try {
      const data = (await res.json()) as {
        ok?: boolean;
        catalog?: number;
        streams?: unknown;
        source?: string;
      };
      if (data && typeof data === "object" && "ok" in data && data.ok === false) {
        return {
          baseUrl,
          healthy: false,
          catalogSize:
            typeof data.catalog === "number" ? data.catalog : null,
          error: "health ok:false",
          streamsOk: parseStreamsOk(data),
          catalogSource:
            typeof data.source === "string" ? data.source : null,
        };
      }
      return {
        baseUrl,
        healthy: true,
        catalogSize: typeof data?.catalog === "number" ? data.catalog : null,
        error: null,
        streamsOk: parseStreamsOk(data),
        catalogSource:
          typeof data?.source === "string" ? data.source : null,
      };
    } catch {
      // Non-JSON 200 still counts as reachable.
      return {
        baseUrl,
        healthy: true,
        catalogSize: null,
        error: null,
        streamsOk: null,
        catalogSource: null,
      };
    }
  } catch (err) {
    const error = formatErrorCause(err);
    logHanimeError("health", err, baseUrl);
    return {
      baseUrl,
      healthy: false,
      catalogSize: null,
      error,
      streamsOk: null,
      catalogSource: null,
    };
  }
}

export async function fetchHanimeTrending(
  time: HanimeTimeWindow = "week",
  page = 0,
): Promise<HanimeCard[]> {
  const outcome = await hanimeFetchJson<{ results?: HanimeCard[] }>(
    `/trending/${encodeURIComponent(time)}/${page}`,
    { revalidate: 60 },
  );
  if (!outcome.ok) return [];
  return Array.isArray(outcome.data?.results) ? outcome.data.results : [];
}

export async function fetchHanimeTags(): Promise<HanimeTagMeta[]> {
  const outcome = await hanimeFetchJson<{ results?: HanimeTagMeta[] }>("/tags", {
    revalidate: 120,
  });
  if (!outcome.ok) return [];
  return Array.isArray(outcome.data?.results) ? outcome.data.results : [];
}

export async function fetchHanimeByTag(
  tag: string,
  page = 0,
): Promise<HanimeCard[]> {
  const outcome = await hanimeFetchJson<{ results?: HanimeCard[] }>(
    `/hentai-tags/${encodeURIComponent(tag)}/${page}`,
    { revalidate: 60 },
  );
  if (!outcome.ok) return [];
  return Array.isArray(outcome.data?.results) ? outcome.data.results : [];
}

export async function searchHanime(
  query: string,
  page = 0,
): Promise<HanimeCard[]> {
  const q = query.trim();
  if (!q) return [];
  const outcome = await hanimeFetchJson<{ results?: HanimeCard[] }>(
    `/search?q=${encodeURIComponent(q)}&page=${page}`,
    { revalidate: 30 },
  );
  if (!outcome.ok) return [];
  return Array.isArray(outcome.data?.results) ? outcome.data.results : [];
}

export async function fetchHanimeWatch(
  slug: string,
  opts?: { metaOnly?: boolean },
): Promise<HanimeVideo | null> {
  const qs = opts?.metaOnly ? "?meta=1" : "";
  const outcome = await hanimeFetchJson<{ results?: HanimeVideo[] }>(
    `/watch/${encodeURIComponent(slug)}${qs}`,
    {
      cache: "no-store",
      timeoutMs: opts?.metaOnly ? 8_000 : 20_000,
    },
  );
  if (!outcome.ok) return null;
  const first = outcome.data?.results?.[0];
  if (!first?.id && !first?.name) return null;
  return {
    ...first,
    slug: first.slug || slug,
    streams: dedupeHanimeStreams((first.streams || []).filter((s) => Boolean(s?.url))),
    stream_error: first.stream_error || null,
    tags: first.tags || [],
    episodes: first.episodes || [],
  };
}

/**
 * Parallel health + list load. Health failure alone does not discard list/tag
 * results (bridge may serve catalog while /health is slow or flaky).
 */
export async function loadHanimeSection(opts: {
  query?: string;
  tag?: string;
  time?: HanimeTimeWindow;
  page?: number;
}): Promise<{
  cards: HanimeCard[];
  tags: HanimeTagMeta[];
  status: HanimeBridgeStatus;
  listError: string | null;
}> {
  const page = opts.page ?? 0;
  const time = opts.time ?? "week";
  const query = opts.query?.trim() || "";
  const tag = opts.tag?.trim() || "";

  const listPath = query
    ? `/search?q=${encodeURIComponent(query)}&page=${page}`
    : tag
      ? `/hentai-tags/${encodeURIComponent(tag)}/${page}`
      : `/trending/${encodeURIComponent(time)}/${page}`;

  const [status, listOutcome, tagsOutcome] = await Promise.all([
    probeHanimeBridge(),
    hanimeFetchJson<{ results?: HanimeCard[] }>(listPath, { revalidate: 60 }),
    hanimeFetchJson<{ results?: HanimeTagMeta[] }>("/tags", { revalidate: 120 }),
  ]);

  const cards =
    listOutcome.ok && Array.isArray(listOutcome.data?.results)
      ? listOutcome.data.results
      : [];
  const tags =
    tagsOutcome.ok && Array.isArray(tagsOutcome.data?.results)
      ? tagsOutcome.data.results
      : [];

  // Prefer list evidence over flaky health.
  const reachable =
    status.healthy || cards.length > 0 || tags.length > 0;
  const listError = listOutcome.ok
    ? null
    : listOutcome.error;
  const mergedError =
    reachable && !listError
      ? null
      : listError || status.error || (tagsOutcome.ok ? null : tagsOutcome.error);

  return {
    cards,
    tags,
    status: {
      ...status,
      healthy: reachable,
      error: mergedError,
    },
    listError,
  };
}

export function stripHanimeHtml(html?: string | null): string {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

export function formatHanimeViews(views?: number | null): string | null {
  if (views == null || !Number.isFinite(Number(views))) return null;
  const n = Number(views);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export function pickBestHanimeStream(
  streams: HanimeStream[],
): HanimeStream | null {
  const playable = dedupeHanimeStreams(streams);
  if (!playable.length) return null;
  return playable[0];
}

/** One stream per height — keeps distinct 720 vs 1080, drops duplicate mirrors. */
export function dedupeHanimeStreams(streams: HanimeStream[]): HanimeStream[] {
  const playable = streams.filter((s) => s.url);
  if (!playable.length) return [];

  const byHeight = new Map<number, HanimeStream>();
  let unknownIdx = 0;
  for (const s of playable) {
    const h = s.height && s.height > 0 ? s.height : 0;
    const key = h > 0 ? h : -(++unknownIdx);
    const prev = byHeight.get(key);
    if (!prev) {
      byHeight.set(key, s);
      continue;
    }
    // Same height from multiple mirrors — prefer shorter/stable URL.
    if ((s.url?.length || 9999) < (prev.url?.length || 9999)) {
      byHeight.set(key, s);
    }
  }

  return [...byHeight.values()].sort(
    (a, b) => (b.height || 0) - (a.height || 0),
  );
}

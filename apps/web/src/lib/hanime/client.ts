/**
 * Server-only client for the ChetMedia hanime bridge (services/hanime).
 * Never call hanime.tv from the browser — use this + adult gate on pages/APIs.
 *
 * Part of the unified `/hentai` catalog (AL adult titles + hanime when up).
 * Same `adultContent` / `canViewAdult` gate as AniLibria hentai.
 *
 * HANIME_API_URL is a **runtime** server env (not NEXT_PUBLIC). Under systemd it
 * must come from EnvironmentFile=…/.env.local (or the process env). Default:
 * http://127.0.0.1:5060. Do not wrap the value in quotes in .env.local — systemd
 * EnvironmentFile keeps the quotes as part of the value.
 */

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

/** Resolve bridge base URL at call time (runtime env / systemd EnvironmentFile). */
export function getHanimeApiBaseUrl(): string {
  return (readRuntimeEnv("HANIME_API_URL") || DEFAULT_HANIME_API_URL).replace(
    /\/$/,
    "",
  );
}

function logHanimeError(context: string, err: unknown, baseUrl: string) {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(`[hanime] ${context} base=${baseUrl}: ${msg}`);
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
  const timeoutMs = opts?.timeoutMs ?? FETCH_TIMEOUT_MS;
  try {
    const init: RequestInit & { next?: { revalidate?: number } } = {
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (opts?.cache) {
      init.cache = opts.cache;
    } else if (opts?.revalidate != null) {
      init.next = { revalidate: opts.revalidate };
    } else {
      // Avoid caching connection failures / empty mid-outage for 120s.
      init.cache = "no-store";
    }
    const res = await fetch(url, init);
    if (!res.ok) {
      const error = `HTTP ${res.status} ${path}`;
      logHanimeError(error, new Error(error), baseUrl);
      return { ok: false, error, status: res.status };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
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

/** Health + diagnostics for logs / admin UI. */
export async function probeHanimeBridge(): Promise<HanimeBridgeStatus> {
  const baseUrl = getHanimeApiBaseUrl();
  try {
    const res = await fetch(`${baseUrl}/health`, {
      cache: "no-store",
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
    });
    if (!res.ok) {
      const error = `health HTTP ${res.status}`;
      logHanimeError(error, new Error(error), baseUrl);
      return { baseUrl, healthy: false, catalogSize: null, error };
    }
    try {
      const data = (await res.json()) as { ok?: boolean; catalog?: number };
      if (data && typeof data === "object" && "ok" in data && data.ok === false) {
        return {
          baseUrl,
          healthy: false,
          catalogSize:
            typeof data.catalog === "number" ? data.catalog : null,
          error: "health ok:false",
        };
      }
      return {
        baseUrl,
        healthy: true,
        catalogSize: typeof data?.catalog === "number" ? data.catalog : null,
        error: null,
      };
    } catch {
      // Non-JSON 200 still counts as reachable.
      return { baseUrl, healthy: true, catalogSize: null, error: null };
    }
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    logHanimeError("health", err, baseUrl);
    return { baseUrl, healthy: false, catalogSize: null, error };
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
): Promise<HanimeVideo | null> {
  const outcome = await hanimeFetchJson<{ results?: HanimeVideo[] }>(
    `/watch/${encodeURIComponent(slug)}`,
    { cache: "no-store", timeoutMs: 20_000 },
  );
  if (!outcome.ok) return null;
  const first = outcome.data?.results?.[0];
  if (!first?.id && !first?.name) return null;
  return {
    ...first,
    slug: first.slug || slug,
    streams: (first.streams || []).filter((s) => Boolean(s?.url)),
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
  const playable = streams.filter((s) => s.url);
  if (!playable.length) return null;
  return [...playable].sort((a, b) => (b.height || 0) - (a.height || 0))[0];
}

/**
 * Server-only client for the ChetMedia hanime bridge (services/hanime).
 * Never call hanime.tv from the browser — use this + adult gate on pages/APIs.
 *
 * Separate from AniLibria «Хентай» genre filter; both require canViewAdult.
 */

const HANIME_API_URL = (
  process.env.HANIME_API_URL || "http://127.0.0.1:5060"
).replace(/\/$/, "");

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

async function hanimeFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await fetch(`${HANIME_API_URL}${path}`, {
      next: { revalidate: 120 },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

export async function checkHanimeHealth(): Promise<boolean> {
  try {
    const res = await fetch(`${HANIME_API_URL}/health`, { cache: "no-store" });
    if (!res.ok) return false;
    const data = (await res.json()) as { ok?: boolean };
    return Boolean(data?.ok);
  } catch {
    return false;
  }
}

export async function fetchHanimeTrending(
  time: HanimeTimeWindow = "week",
  page = 0,
): Promise<HanimeCard[]> {
  const data = await hanimeFetch<{ results?: HanimeCard[] }>(
    `/trending/${encodeURIComponent(time)}/${page}`,
  );
  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchHanimeTags(): Promise<HanimeTagMeta[]> {
  const data = await hanimeFetch<{ results?: HanimeTagMeta[] }>("/tags");
  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchHanimeByTag(
  tag: string,
  page = 0,
): Promise<HanimeCard[]> {
  const data = await hanimeFetch<{ results?: HanimeCard[] }>(
    `/hentai-tags/${encodeURIComponent(tag)}/${page}`,
  );
  return Array.isArray(data?.results) ? data.results : [];
}

export async function searchHanime(
  query: string,
  page = 0,
): Promise<HanimeCard[]> {
  const q = query.trim();
  if (!q) return [];
  const data = await hanimeFetch<{ results?: HanimeCard[] }>(
    `/search?q=${encodeURIComponent(q)}&page=${page}`,
  );
  return Array.isArray(data?.results) ? data.results : [];
}

export async function fetchHanimeWatch(
  slug: string,
): Promise<HanimeVideo | null> {
  const data = await hanimeFetch<{ results?: HanimeVideo[] }>(
    `/watch/${encodeURIComponent(slug)}`,
  );
  const first = data?.results?.[0];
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

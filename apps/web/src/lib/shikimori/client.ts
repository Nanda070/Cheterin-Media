import type { ShikimoriAnime } from "@/lib/shikimori/types";

export type { ShikimoriAnime };
export {
  animeHeroImage,
  animePoster,
  animeSlug,
  animeTitle,
  animeYear,
} from "@/lib/shikimori/types";

/** Tried in order; shikimori.one stalls from some networks while the mirror stays up. */
const SHIKIMORI_API_HOSTS = (process.env.SHIKIMORI_API_HOSTS || "shikimori.one,shikimori.io")
  .split(",")
  .map((h) => h.trim())
  .filter(Boolean);

/** Host that answered last; tried first so a stalled primary costs one timeout, not one per request. */
let shikiPreferredHost = SHIKIMORI_API_HOSTS[0];

function shikiHostsInOrder(): string[] {
  return [
    shikiPreferredHost,
    ...SHIKIMORI_API_HOSTS.filter((h) => h !== shikiPreferredHost),
  ];
}

const DEFAULT_UA =
  process.env.SHIKIMORI_USER_AGENT ||
  "ChetMedia/0.1 (local; https://chetmedia.com; support@chetmedia.com)";

type GraphQlResponse<T> = {
  data?: T;
  errors?: { message: string }[];
};

type RestAnime = {
  id: number;
  name: string;
  russian?: string | null;
  score?: string | number | null;
  status?: string | null;
  kind?: string | null;
  episodes?: number | null;
  episodes_aired?: number | null;
  /** Minutes per episode. */
  duration?: number | null;
  aired_on?: string | null;
  url?: string | null;
  description?: string | null;
  image?: { original?: string; preview?: string } | null;
  genres?: { id: number; name: string; russian?: string | null }[] | null;
};

type RestScreenshot = {
  original?: string | null;
  preview?: string | null;
};

function restPosterUrl(path?: string | null) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `https://shikimori.one${path}`;
}

function mapRestAnime(item: RestAnime): ShikimoriAnime {
  const original = restPosterUrl(item.image?.original);
  const preview = restPosterUrl(item.image?.preview);
  return {
    id: String(item.id),
    name: item.name,
    russian: item.russian,
    score: item.score != null ? Number(item.score) : null,
    status: item.status,
    kind: item.kind,
    episodes: item.episodes,
    episodesAired: item.episodes_aired,
    season: item.aired_on?.slice(0, 7) || null,
    url: item.url ? `https://shikimori.one${item.url}` : null,
    description: item.description,
    poster: original || preview ? { originalUrl: original, mainUrl: preview || original } : null,
    genres: item.genres?.map((g) => ({
      id: String(g.id),
      name: g.name,
      russian: g.russian,
    })),
  };
}

/** Per-request budget when Shikimori/CF stalls after TLS (0 bytes). */
const SHIKIMORI_TIMEOUT_MS = 2500;
/** Skip further upstream calls after a hard failure so SSR is not ~10s×N. */
const SHIKIMORI_COOLDOWN_MS = 90_000;

let shikiDisabledUntil = 0;

function shikiAvailable(): boolean {
  return Date.now() >= shikiDisabledUntil;
}

function markShikiSuccess(): void {
  shikiDisabledUntil = 0;
}

function markShikiFailure(): void {
  shikiDisabledUntil = Date.now() + SHIKIMORI_COOLDOWN_MS;
}

/** Test helper — force the upstream cooldown. */
export function forceShikimoriUnavailableForTests(cooldownMs = SHIKIMORI_COOLDOWN_MS): void {
  shikiDisabledUntil = Date.now() + Math.max(0, cooldownMs);
}

/** Test helper — clear the upstream cooldown. */
export function resetShikimoriCircuitForTests(): void {
  shikiDisabledUntil = 0;
}

/** Test helper — whether Shikimori calls are currently short-circuited. */
export function isShikimoriCircuitOpenForTests(): boolean {
  return !shikiAvailable();
}

function fetchSignal(timeoutMs = SHIKIMORI_TIMEOUT_MS): AbortSignal | undefined {
  return typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
    ? AbortSignal.timeout(timeoutMs)
    : undefined;
}

function isTimeoutLike(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name || "") : "";
  const msg = "message" in err ? String((err as { message?: unknown }).message || "") : "";
  return (
    name === "TimeoutError" ||
    name === "AbortError" ||
    /timeout|aborted|UND_ERR_CONNECT|ENOTFOUND|ECONNREFUSED|ECONNRESET/i.test(
      `${name} ${msg}`,
    )
  );
}

async function shikimoriGraphqlFetch<T>(query: string, variables?: Record<string, unknown>) {
  if (!shikiAvailable()) {
    throw new Error("Shikimori circuit open");
  }
  let lastErr: unknown;
  for (const host of shikiHostsInOrder()) {
    try {
      const res = await fetch(`https://${host}/api/graphql`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "User-Agent": DEFAULT_UA,
        },
        body: JSON.stringify({ query, variables }),
        signal: fetchSignal(),
        next: { revalidate: 3600 },
      });

      if (!res.ok) {
        // Auth/4xx from a live host — do not trip the circuit or try a mirror.
        if (res.status < 500) throw new Error(`Shikimori HTTP ${res.status}`);
        lastErr = new Error(`Shikimori HTTP ${res.status}`);
        continue;
      }

      const json = (await res.json()) as GraphQlResponse<T>;
      if (json.errors?.length) {
        throw new Error(json.errors.map((e) => e.message).join("; "));
      }
      if (!json.data) {
        throw new Error("Shikimori: empty response");
      }
      shikiPreferredHost = host;
      markShikiSuccess();
      return json.data;
    } catch (err) {
      if (!isTimeoutLike(err)) throw err;
      lastErr = err;
    }
  }
  markShikiFailure();
  throw lastErr instanceof Error ? lastErr : new Error("Shikimori unavailable");
}

async function shikimoriRestFetchJson<T>(
  path: string,
  opts: { noStore?: boolean } = {},
): Promise<T> {
  if (!shikiAvailable()) {
    throw new Error("Shikimori circuit open");
  }
  let lastErr: unknown;
  for (const host of shikiHostsInOrder()) {
    try {
      const res = await fetch(`https://${host}/api${path}`, {
        headers: {
          "User-Agent": DEFAULT_UA,
          Accept: "application/json",
        },
        signal: fetchSignal(),
        ...(opts.noStore ? { cache: "no-store" as const } : { next: { revalidate: 3600 } }),
      });
      if (!res.ok) {
        if (res.status < 500) throw new Error(`Shikimori HTTP ${res.status}`);
        lastErr = new Error(`Shikimori HTTP ${res.status}`);
        continue;
      }
      shikiPreferredHost = host;
      markShikiSuccess();
      return (await res.json()) as T;
    } catch (err) {
      if (!isTimeoutLike(err)) throw err;
      lastErr = err;
    }
  }
  markShikiFailure();
  throw lastErr instanceof Error ? lastErr : new Error("Shikimori unavailable");
}

const ANIME_FIELDS = `
  id
  malId
  name
  russian
  score
  status
  kind
  episodes
  episodesAired
  season
  url
  description
  poster { originalUrl mainUrl }
  genres { id name russian }
`;

async function withRestFallback(
  graphql: () => Promise<ShikimoriAnime[]>,
  restPath: string,
): Promise<ShikimoriAnime[]> {
  if (!shikiAvailable()) return [];

  try {
    const rows = await graphql();
    // GraphQL search can return an empty list for a valid title while the REST
    // endpoint still has the record. Treat that as a soft miss, not an
    // authoritative absence — callers need episodesAired to bound playback.
    if (rows.length) return rows;
  } catch {
    // Hard upstream stall — skip REST in the same request (circuit already open).
    if (!shikiAvailable()) return [];
    // Soft GraphQL miss / 4xx — REST fallback below.
  }

  try {
    const rows = await shikimoriRestFetchJson<RestAnime[]>(restPath);
    return rows.map(mapRestAnime);
  } catch {
    return [];
  }
}

export async function fetchPopularAnime(limit = 12): Promise<ShikimoriAnime[]> {
  return withRestFallback(
    async () => {
      const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
        `query ($limit: PositiveInt) {
          animes(limit: $limit, order: popularity, kind: "!special") {
            ${ANIME_FIELDS}
          }
        }`,
        { limit },
      );
      return data.animes;
    },
    `/animes?limit=${limit}&order=popularity&kind=!special`,
  );
}

/** Currently airing titles, most popular first (fallback when AniLibria ongoing is empty). */
export async function fetchOngoingAnime(limit = 24): Promise<ShikimoriAnime[]> {
  return withRestFallback(
    async () => {
      const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
        `query ($limit: PositiveInt) {
          animes(limit: $limit, order: popularity, status: "ongoing", kind: "!special") {
            ${ANIME_FIELDS}
          }
        }`,
        { limit },
      );
      return data.animes;
    },
    `/animes?limit=${limit}&order=popularity&status=ongoing&kind=!special`,
  );
}

export async function fetchTopAnime(limit = 24): Promise<ShikimoriAnime[]> {
  const pageSize = 50;
  if (limit <= pageSize) {
    return withRestFallback(
      async () => {
        const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
          `query ($limit: PositiveInt) {
            animes(limit: $limit, order: ranked, kind: "!special") {
              ${ANIME_FIELDS}
            }
          }`,
          { limit },
        );
        return data.animes;
      },
      `/animes?limit=${limit}&order=ranked&kind=!special`,
    );
  }

  const out: ShikimoriAnime[] = [];
  const pages = Math.ceil(limit / pageSize);
  for (let page = 1; page <= pages; page++) {
    const batchLimit = Math.min(pageSize, limit - out.length);
    const batch = await withRestFallback(
      async () => {
        const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
          `query ($limit: PositiveInt, $page: PositiveInt) {
            animes(limit: $limit, page: $page, order: ranked, kind: "!special") {
              ${ANIME_FIELDS}
            }
          }`,
          { limit: batchLimit, page },
        );
        return data.animes;
      },
      `/animes?limit=${batchLimit}&page=${page}&order=ranked&kind=!special`,
    );
    if (!batch.length) break;
    out.push(...batch);
    if (batch.length < batchLimit) break;
  }
  return out.slice(0, limit);
}

export async function searchAnime(search: string, limit = 24): Promise<ShikimoriAnime[]> {
  return withRestFallback(
    async () => {
      const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
        `query ($search: String, $limit: PositiveInt) {
          animes(search: $search, limit: $limit, order: popularity) {
            ${ANIME_FIELDS}
          }
        }`,
        { search, limit },
      );
      return data.animes;
    },
    `/animes?limit=${limit}&search=${encodeURIComponent(search)}&order=popularity`,
  );
}

export async function fetchAnimeById(id: string): Promise<ShikimoriAnime | null> {
  if (!shikiAvailable()) return null;

  try {
    const data = await shikimoriGraphqlFetch<{ animes: ShikimoriAnime[] }>(
      `query ($ids: String) {
        animes(ids: $ids, limit: 1) {
          ${ANIME_FIELDS}
        }
      }`,
      { ids: id },
    );
    if (data.animes[0]) return data.animes[0];
  } catch {
    if (!shikiAvailable()) return null;
    // GraphQL currently 404s; fall through to REST.
  }

  try {
    const item = await shikimoriRestFetchJson<RestAnime>(`/animes/${id}`);
    return item ? mapRestAnime(item) : null;
  } catch {
    return null;
  }
}

/** Episode length in minutes from Shikimori REST; null on any failure. */
export async function softFetchEpisodeMinutes(id: number): Promise<number | null> {
  if (!Number.isInteger(id) || id <= 0 || !shikiAvailable()) return null;
  try {
    const item = await shikimoriRestFetchJson<RestAnime>(`/animes/${id}`);
    const d = item?.duration;
    return typeof d === "number" && d > 0 ? d : null;
  } catch {
    return null;
  }
}

const backdropMemoryCache = new Map<
  string,
  { value: string | null; expiresAt: number }
>();
const BACKDROP_CACHE_MAX = 256;
const BACKDROP_CACHE_TTL_MS = 60 * 60 * 1000;

/**
 * Highest-resolution Shikimori screenshot for a title-page hero fallback.
 * The small bounded memory cache avoids both repeated API calls and unbounded
 * Next fetch-cache growth on hosts with limited disk.
 */
export async function softFetchAnimeBackdrop(id: string): Promise<string | null> {
  const normalizedId = id.trim();
  if (!/^\d+$/.test(normalizedId)) return null;

  const now = Date.now();
  const cached = backdropMemoryCache.get(normalizedId);
  if (cached && cached.expiresAt > now) return cached.value;
  if (cached) backdropMemoryCache.delete(normalizedId);

  let value: string | null = null;
  if (shikiAvailable()) {
    try {
      // Host fallback + circuit handling live in shikimoriRestFetchJson; no-store keeps
      // the Next fetch-cache from growing (see in-memory cache below).
      const screenshots = await shikimoriRestFetchJson<RestScreenshot[]>(
        `/animes/${encodeURIComponent(normalizedId)}/screenshots`,
        { noStore: true },
      );
      const screenshot = screenshots.find((item) => item.original || item.preview);
      value = restPosterUrl(screenshot?.original || screenshot?.preview);
    } catch {
      // Optional artwork must never make the title page fail.
    }
  }

  if (backdropMemoryCache.size >= BACKDROP_CACHE_MAX) {
    const oldestKey = backdropMemoryCache.keys().next().value;
    if (oldestKey) backdropMemoryCache.delete(oldestKey);
  }
  backdropMemoryCache.set(normalizedId, {
    value,
    expiresAt: now + BACKDROP_CACHE_TTL_MS,
  });
  return value;
}

function normalizeTitleKey(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function pickBestTitleMatch(
  results: ShikimoriAnime[],
  query: string,
): ShikimoriAnime | null {
  if (!results.length) return null;
  const needle = normalizeTitleKey(query);
  if (!needle) return null;

  const scored = results.map((item) => {
    const keys = [item.name, item.russian]
      .filter(Boolean)
      .map((v) => normalizeTitleKey(String(v)));
    let rank = 0;
    for (const key of keys) {
      if (key === needle) rank = Math.max(rank, 3);
      else if (key.includes(needle) || (needle.includes(key) && key.length >= Math.max(6, needle.length * 0.55))) {
        rank = Math.max(rank, 2);
      }
    }
    return { item, rank };
  });

  scored.sort((a, b) => b.rank - a.rank);
  // Require at least a solid contains/exact hit — never first-result fallback.
  return scored[0]?.rank && scored[0].rank >= 2 ? scored[0].item : null;
}

/** Soft title search for AniLibria / secondary slugs ↔ Shikimori. Never throws. */
export async function softFetchAnimeByTitles(
  titles: (string | null | undefined)[],
): Promise<ShikimoriAnime | null> {
  const queries: string[] = [];
  const seen = new Set<string>();
  for (const raw of titles) {
    const query = raw?.trim();
    if (!query) continue;
    const key = normalizeTitleKey(query);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    queries.push(query);
    if (queries.length >= 2) break;
  }
  if (!queries.length) return null;

  // Parallelize the first two distinct titles — sequential was a common TTFB sink.
  const matches = await Promise.all(
    queries.map(async (query) => {
      try {
        const results = await searchAnime(query, 8);
        return pickBestTitleMatch(results, query);
      } catch {
        return null;
      }
    }),
  );
  return matches.find(Boolean) ?? null;
}

/** Soft title search for score enrichment (AniLibria ↔ Shikimori). Never throws. */
export async function softFetchAnimeScoreByTitles(
  titles: (string | null | undefined)[],
): Promise<number | null> {
  const match = await softFetchAnimeByTitles(titles);
  const score = match?.score != null ? Number(match.score) : NaN;
  return Number.isFinite(score) && score > 0 ? score : null;
}

type RestRelatedRow = {
  relation?: string | null;
  relation_russian?: string | null;
  anime?: RestAnime | null;
  manga?: unknown;
};

/**
 * Relations that belong in franchise / season rails.
 * Drop `character` / `other` — Shikimori uses those for crossover specials
 * (One Piece ↔ Toriko ↔ Dragon Ball Z) that are not franchise seasons.
 */
const FRANCHISE_RELATED_RELATIONS = new Set([
  "sequel",
  "prequel",
  "parent_story",
  "side_story",
  "alternative_version",
  "alternative_setting",
  "full_story",
  "summary",
]);

function isFranchiseRelatedRelation(relation?: string | null): boolean {
  const r = String(relation || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
  if (!r) return true; // unknown — keep; season filter still applies
  return FRANCHISE_RELATED_RELATIONS.has(r);
}

type RestFranchiseNode = {
  id: number;
  date?: number | null;
  name?: string | null;
  image_url?: string | null;
  url?: string | null;
  year?: number | null;
  kind?: string | null;
  weight?: number | null;
};

type RestFranchise = {
  nodes?: RestFranchiseNode[] | null;
  current_id?: number | null;
};

function mapFranchiseNode(node: RestFranchiseNode): ShikimoriAnime {
  const poster = restPosterUrl(node.image_url);
  // Prefer latin slug from /animes/{id}-{slug} when present.
  const slugName = node.url?.match(/\/animes\/\d+-(.+)$/)?.[1]?.replace(/-/g, " ");
  return {
    id: String(node.id),
    name: slugName || node.name || "Anime",
    russian: node.name || null,
    score: null,
    status: null,
    kind: node.kind || null,
    episodes: null,
    episodesAired: null,
    season: node.year != null ? String(node.year) : null,
    url: node.url ? `https://shikimori.one${node.url}` : null,
    poster: poster ? { originalUrl: poster, mainUrl: poster } : null,
  };
}

async function softRestRelated(id: string | number): Promise<ShikimoriAnime[]> {
  try {
    const rows = await shikimoriRestFetchJson<RestRelatedRow[]>(`/animes/${id}/related`);
    return (rows || [])
      .filter((row) => isFranchiseRelatedRelation(row.relation))
      .map((row) => (row.anime ? mapRestAnime(row.anime) : null))
      .filter((a): a is ShikimoriAnime => Boolean(a));
  } catch {
    return [];
  }
}

async function softRestFranchise(id: string | number): Promise<ShikimoriAnime[]> {
  try {
    const data = await shikimoriRestFetchJson<RestFranchise>(`/animes/${id}/franchise`);
    const current = data.current_id != null ? String(data.current_id) : String(id);
    return (data.nodes || [])
      .filter((node) => String(node.id) !== current)
      .sort((a, b) => (b.weight || 0) - (a.weight || 0) || (b.date || 0) - (a.date || 0))
      .map(mapFranchiseNode);
  } catch {
    return [];
  }
}

/**
 * Soft fetch franchise / related anime from Shikimori REST.
 * GraphQL may 404 — never throws; empty on failure.
 */
export async function softFetchRelatedAnime(
  shikimoriId: string | number,
): Promise<ShikimoriAnime[]> {
  const id = String(shikimoriId || "").trim();
  if (!id || !/^\d+$/.test(id)) return [];

  const [related, franchise] = await Promise.all([
    softRestRelated(id),
    softRestFranchise(id),
  ]);

  const byId = new Map<string, ShikimoriAnime>();
  // Related rows usually have richer posters / scores; franchise fills seasons/OVAs gaps.
  for (const item of related) {
    if (item.id === id) continue;
    byId.set(item.id, item);
  }
  for (const item of franchise) {
    if (item.id === id) continue;
    const prev = byId.get(item.id);
    if (!prev) {
      byId.set(item.id, item);
      continue;
    }
    byId.set(item.id, {
      ...item,
      ...prev,
      poster: prev.poster || item.poster,
      score: prev.score ?? item.score,
      kind: prev.kind || item.kind,
      season: prev.season || item.season,
    });
  }

  return Array.from(byId.values());
}

type RestVideo = {
  id?: number;
  url?: string | null;
  player_url?: string | null;
  name?: string | null;
  kind?: string | null;
  hosting?: string | null;
  image_url?: string | null;
};

type RestAnimeWithVideos = RestAnime & { videos?: RestVideo[] | null };

/** Extract a YouTube video id from Shikimori video URLs / player embeds. */
function youtubeIdFromVideo(video: RestVideo): string | null {
  const candidates = [video.player_url, video.url].filter(Boolean) as string[];
  for (const raw of candidates) {
    try {
      const u = new URL(raw);
      if (u.hostname.includes("youtu.be")) {
        const id = u.pathname.replace(/^\//, "").split("/")[0];
        if (id && /^[\w-]{6,}$/.test(id)) return id;
      }
      if (u.hostname.includes("youtube.com")) {
        const v = u.searchParams.get("v");
        if (v && /^[\w-]{6,}$/.test(v)) return v;
        const embed = u.pathname.match(/\/embed\/([\w-]{6,})/);
        if (embed?.[1]) return embed[1];
      }
    } catch {
      const m = String(raw).match(
        /(?:youtu\.be\/|youtube\.com\/(?:embed\/|watch\?v=))([\w-]{6,})/,
      );
      if (m?.[1]) return m[1];
    }
  }
  return null;
}

/**
 * Strip Shikimori BBCode-style markup from description text.
 *
 * Shikimori description fields contain tags like:
 *   [character=111245 рудеус-грейрат]Рудеус[/character]
 *   [anime=ID]Title[/anime]   [person=ID]Name[/person]
 *   [url=https://...]text[/url]   [br]
 *
 * We keep the inner text and drop the wrapper tags.
 */
export function stripShikiMarkup(text: string | null | undefined): string {
  if (!text) return "";
  return (
    text
      // [tag=...]inner[/tag] or [tag]inner[/tag] → inner
      .replace(/\[[\w-]+=?[^\]]*\]([\s\S]*?)\[\/[\w-]+\]/g, "$1")
      // [br] or [br/] → newline
      .replace(/\[br\/?]/gi, "\n")
      // Any remaining [tag] or [/tag] standalone
      .replace(/\[\/?\w[^\]]*\]/g, "")
      // Strip residual HTML tags (Shikimori sometimes returns <br> etc.)
      .replace(/<[^>]+>/g, " ")
      .replace(/  +/g, " ")
      .trim()
  );
}

/**
 * Soft-fetch a YouTube trailer / PV id for an anime from Shikimori REST videos.
 * Never throws; null when missing.
 */
export async function softFetchAnimeTrailerYoutubeId(
  shikimoriId: string | number,
): Promise<string | null> {
  const id = String(shikimoriId || "").trim();
  if (!id || !/^\d+$/.test(id)) return null;
  try {
    const data = await shikimoriRestFetchJson<RestAnimeWithVideos>(`/animes/${id}`);
    const videos = data.videos || [];
    if (!videos.length) return null;

    const rank = (v: RestVideo) => {
      const kind = (v.kind || "").toLowerCase();
      const hosting = (v.hosting || "").toLowerCase();
      let score = 0;
      if (hosting.includes("youtube") || youtubeIdFromVideo(v)) score += 10;
      if (kind === "op" || kind.includes("trailer") || kind === "pv") score += 5;
      if (kind.includes("pv")) score += 2;
      return score;
    };

    const sorted = [...videos].sort((a, b) => rank(b) - rank(a));
    for (const video of sorted) {
      const yt = youtubeIdFromVideo(video);
      if (yt) return yt;
    }
    return null;
  } catch {
    return null;
  }
}

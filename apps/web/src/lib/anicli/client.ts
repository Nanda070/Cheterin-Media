import type { ShikimoriAnime } from "@/lib/shikimori/types";
import { ensureAbsolutePoster, preferFullSizePoster } from "@/lib/media";
import { structuredLog } from "@/lib/observability/log";
import { reportError } from "@/lib/observability/report-error";

const ANICLI_API_URL = process.env.ANICLI_API_URL || "http://127.0.0.1:5055";

/** Stable user-facing /api/watch/resolve error when the AniCLI bridge is down. */
export const BRIDGE_UNAVAILABLE = "bridge_unavailable" as const;

/** Non-2xx from the bridge; `status` lets callers tell "not found" from outages. */
export class AnicliHttpError extends Error {
  constructor(readonly status: number) {
    super(`anicli bridge HTTP ${status}`);
    this.name = "AnicliHttpError";
  }
}

/** Next's prerender probe for no-store fetch — control flow, not a failure. */
function isNextDynamicUsage(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    (error as { digest?: unknown }).digest === "DYNAMIC_SERVER_USAGE"
  );
}

function reportBridgeFailure(path: string, error: unknown): void {
  if (isNextDynamicUsage(error)) return;
  // Unknown / stale ids (404) and rejected params (422) are expected — keep
  // them out of the error stream so real bridge outages stand out.
  if (error instanceof AnicliHttpError && (error.status === 404 || error.status === 422)) {
    structuredLog("warn", "anicli bridge not found", {
      route: `anicli:${path}`,
      status: error.status,
      bridge: true,
      path,
    });
    return;
  }
  reportError({
    message: "anicli bridge failure",
    error,
    route: `anicli:${path}`,
    extra: { bridge: true, path },
  });
}

export type StreamProvider =
  | "anilibria"
  | "alloha"
  | "collaps"
  | "kodik"
  /** Legacy -av slug / cached cards only — player no longer lists AnimeVost. */
  | "animevost";

export type AnicliSource = {
  provider: StreamProvider;
  label: string;
  quality: number;
  type: string;
  hlsUrl: string;
  /** Dub / voice team label (озвучка), when the provider exposes one. */
  voiceLabel?: string | null;
  /** Alias of voiceLabel from bridge payloads (Kodik/Alloha/Collaps). */
  translation?: string | null;
  opening?: { start?: number | null; stop?: number | null } | null;
  ending?: { start?: number | null; stop?: number | null } | null;
  /** 0–1 match confidence from bridge; weak Kodik hits should not win. */
  confidence?: number | null;
};

export type AnicliResolve = {
  found: boolean;
  provider?: StreamProvider | "none";
  providers?: StreamProvider[];
  providers_status?: Record<string, string>;
  fallback_of?: string;
  release?: {
    id: number;
    title?: string;
    title_en?: string;
    poster?: string;
    backdrop?: string;
    episodes_total?: number;
  } | null;
  episode?: number;
  episode_title?: string;
  sources: AnicliSource[];
  error?: string;
  episodes_available?: number[];
  /** Max episodes across providers (may exceed AniLibria-only release). */
  episodes_total?: number;
  /**
   * Last episode some provider can actually play (AniLibria listed ordinals,
   * Kodik/Alloha linked). Unlike `episodes_total`, never a planned count.
   */
  episodes_playable?: number | null;
  /** Per-provider playable span, e.g. `{ anilibria: 2, kodik: 10 }`. */
  provider_spans?: Record<string, number>;
};

export type AnicliReleaseCard = {
  id: number | string;
  title?: string;
  title_en?: string;
  year?: number;
  /** AniLibria type.value when known (TV / MOVIE / OVA / …). */
  type?: string | null;
  is_ongoing?: boolean;
  episodes_total?: number;
  description?: string;
  /** Full poster.src from Aniliberty (~455×650) — use for cards. */
  poster?: string;
  /** Landscape art: banner/wallpaper or episode preview.src (~1920×1080). */
  backdrop?: string;
  publish_day?: { value?: number | null; description?: string | null };
  fresh_at?: string;
  /** Unified catalog: which wired sources have this title. */
  providers?: StreamProvider[];
  primary_provider?: StreamProvider;
  shikimori_id?: string | number | null;
  slug?: string;
  genres?: string[] | null;
  /** 0–10 style score when a source provides one (Kodik/Alloha). */
  score?: number | null;
  rating?: number | null;
  /** Favorites / votes proxy for popularity sorting. */
  popularity?: number | null;
  /** Present when bridge/AniLiberty includes franchise members on the release. */
  related?: AnicliReleaseCard[] | null;
  franchise?: AnicliReleaseCard[] | null;
  /** Unified catalog: raw provider ids (kodik/alloha/…) before prefixing. */
  source_ids?: Partial<Record<StreamProvider, string | number>> | null;
  provider_id?: string | number | null;
};

export type AnicliEpisode = {
  ordinal: number;
  /** Original float ordinal when present (e.g. 1.5 specials). */
  ordinal_raw?: number | null;
  title?: string;
  opening?: { start?: number | null; stop?: number | null } | null;
  ending?: { start?: number | null; stop?: number | null } | null;
  duration?: number;
  /** Episode preview.src (often 1920×1080 landscape). */
  preview?: string | null;
  hls_480?: string | null;
  hls_720?: string | null;
  hls_1080?: string | null;
};

export type AnicliReleaseDetail = {
  release: AnicliReleaseCard;
  episodes: AnicliEpisode[];
};

function absolutePoster(
  url?: string | null,
  opts?: { full?: boolean },
): string | undefined {
  // Cards keep API size (often thumbs); hero/backdrop may force full-res.
  if (opts?.full) return preferFullSizePoster(url) || undefined;
  return ensureAbsolutePoster(url) || undefined;
}

function normalizeCard(card: AnicliReleaseCard): AnicliReleaseCard {
  return {
    ...card,
    poster: absolutePoster(card.poster),
    backdrop: absolutePoster(card.backdrop, { full: true }),
  };
}

function backdropFromDetail(detail: AnicliReleaseDetail): string | undefined {
  if (detail.release.backdrop) return absolutePoster(detail.release.backdrop, { full: true });
  const withPreview = detail.episodes.find((ep) => ep.preview);
  return absolutePoster(withPreview?.preview, { full: true });
}

type AnicliFetchOpts = {
  /** No-op: every bridge fetch is no-store. Kept as call-site intent. */
  fresh?: boolean;
  /** No-op: every bridge fetch is no-store (fetch-cache disk growth). */
  revalidate?: number;
  /** Soft timeout — hang-prone bridge on 1GB VMs. Default 8s. */
  timeoutMs?: number;
};

async function anicliFetch<T>(path: string, opts?: AnicliFetchOpts): Promise<T> {
  const timeoutMs = opts?.timeoutMs ?? 8000;
  const signal =
    typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
      ? AbortSignal.timeout(timeoutMs)
      : undefined;
  const res = await fetch(`${ANICLI_API_URL}${path}`, {
    signal,
    // Always no-store: bridge responses must not land in Next's on-disk
    // fetch-cache (unbounded growth on the small VPS — see AGENTS.md).
    cache: "no-store",
  });
  if (!res.ok) {
    throw new AnicliHttpError(res.status);
  }
  return res.json() as Promise<T>;
}

export function anilibriaSlug(card: Pick<AnicliReleaseCard, "id" | "title" | "title_en">) {
  const raw = card.title_en || card.title || "anime";
  const base = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  const id = String(card.id);
  const idPart = /^(al|av|kd|ah|cl)\d+$/i.test(id) ? id : `al${id}`;
  return `${base || "anime"}-${idPart}`;
}

export type CatalogSlugSource =
  | "anilibria"
  | "animevost"
  | "kodik"
  | "alloha"
  | "collaps"
  | "shikimori";

const SLUG_PREFIX: Record<string, CatalogSlugSource> = {
  al: "anilibria",
  av: "animevost",
  kd: "kodik",
  ah: "alloha",
  cl: "collaps",
};

export function parseCatalogSlug(slug: string): {
  source: CatalogSlugSource;
  id: string;
  titleHint?: string;
} | null {
  // Digits preferred; Alloha may use token hashes (hex) when KP id is absent.
  const tagged = slug.match(/^(.*)-(al|av|kd|ah|cl)([a-z0-9]+)$/i);
  if (tagged) {
    const prefix = tagged[2].toLowerCase();
    const source = SLUG_PREFIX[prefix];
    if (!source) return null;
    const hint = tagged[1].replace(/-+/g, " ").trim();
    return { source, id: tagged[3], titleHint: hint || undefined };
  }
  const shiki = slug.match(/-(\d+)$/);
  if (shiki) return { source: "shikimori", id: shiki[1] };
  return null;
}

const PROVIDER_ID_PREFIX: Record<string, string> = {
  anilibria: "al",
  kodik: "kd",
  alloha: "ah",
  collaps: "cl",
  animevost: "av",
};

/** True when id is a stable URL tail (al123 / kd62078), not an Alloha token hash. */
export function isStableCatalogId(id: string): boolean {
  return /^(al|av|kd|ah|cl)\d+$/i.test(id.trim());
}

function prefixedIdFromParsed(
  parsed: NonNullable<ReturnType<typeof parseCatalogSlug>>,
): string | null {
  const prefix =
    parsed.source === "anilibria"
      ? "al"
      : parsed.source === "kodik"
        ? "kd"
        : parsed.source === "alloha"
          ? "ah"
          : parsed.source === "collaps"
            ? "cl"
            : parsed.source === "animevost"
              ? "av"
              : null;
  return prefix ? `${prefix}${parsed.id}` : null;
}

/**
 * Pick a navigable public slug. Prefer the request URL when it already loads
 * (e.g. …-kd62078) over a card-derived Alloha hash slug that 404s on /anime.
 */
export function preferNavigableCatalogSlug(
  requestSlug: string,
  cardDerivedSlug: string,
): string {
  const req = parseCatalogSlug(requestSlug);
  const reqId = req ? prefixedIdFromParsed(req) : null;
  if (req && req.source !== "shikimori" && reqId && isStableCatalogId(reqId)) {
    const derived = parseCatalogSlug(cardDerivedSlug);
    const derivedId = derived ? prefixedIdFromParsed(derived) : null;
    if (!derivedId || !isStableCatalogId(derivedId)) return requestSlug;
    // Both stable — keep the URL that already worked.
    return requestSlug;
  }
  if (parseCatalogSlug(cardDerivedSlug)) return cardDerivedSlug;
  return requestSlug || cardDerivedSlug;
}

/** Canonical id for animeSlug: al123 / av3922 / … */
export function catalogCardId(card: AnicliReleaseCard): string {
  const raw = String(card.id ?? "").trim();
  if (isStableCatalogId(raw)) return raw.toLowerCase();

  // Prefer numeric source ids (AniLibria/Kodik) over Alloha token hashes.
  const sourceIds = card.source_ids;
  if (sourceIds) {
    for (const prov of [
      "anilibria",
      "kodik",
      "alloha",
      "collaps",
      "animevost",
    ] as const) {
      const rid = sourceIds[prov];
      if (rid != null && /^\d+$/.test(String(rid))) {
        return `${PROVIDER_ID_PREFIX[prov]}${rid}`;
      }
    }
  }

  // Already prefixed (incl. ah + hex token) — never double-prefix to ahah….
  if (/^(al|av|kd|ah|cl)/i.test(raw)) return raw.toLowerCase();

  const provider = card.primary_provider || "anilibria";
  const prefix = PROVIDER_ID_PREFIX[provider] || "al";
  return `${prefix}${raw}`;
}

export function anicliToAnime(card: AnicliReleaseCard): ShikimoriAnime {
  const poster = card.poster || null;
  const backdrop = card.backdrop || null;
  const scoreRaw = card.score ?? card.rating;
  const scoreNum =
    scoreRaw != null && Number.isFinite(Number(scoreRaw)) ? Number(scoreRaw) : null;
  const genres = (card.genres || [])
    .map((name) => String(name || "").trim())
    .filter(Boolean)
    .map((name) => ({
      id: name.toLowerCase(),
      name,
      russian: name,
    }));
  const type = String(card.type || "").trim().toLowerCase();
  const kind =
    type === "movie" || type === "film"
      ? "movie"
      : type === "ova"
        ? "ova"
        : type === "ona"
          ? "ona"
          : type === "special"
            ? "special"
            : type === "tv" || !type
              ? "tv"
              : type;
  const malRaw =
    card.shikimori_id != null ? String(card.shikimori_id).trim() : "";
  const malId = /^\d+$/.test(malRaw) ? malRaw : null;
  return {
    id: catalogCardId(card),
    malId,
    name: card.title_en || card.title || "Anime",
    russian: card.title || card.title_en || null,
    score: scoreNum,
    status: card.is_ongoing ? "ongoing" : "released",
    kind,
    episodes: card.episodes_total ?? null,
    episodesAired: card.episodes_total ?? null,
    season: card.year ? String(card.year) : null,
    description: card.description ?? null,
    poster: poster ? { originalUrl: poster, mainUrl: poster } : null,
    backdrop,
    providers: card.providers,
    genres: genres.length ? genres : null,
  };
}

/** Enrich release cards with landscape episode-preview backdrops for hero use. */
export async function enrichAnicliBackdrops(
  cards: AnicliReleaseCard[],
  limit = 8,
): Promise<AnicliReleaseCard[]> {
  const targets = cards.slice(0, limit);
  const details = await Promise.all(
    targets.map((card) => fetchAnicliRelease(card.id).catch(() => null)),
  );
  return cards.map((card, index) => {
    if (index >= targets.length) return card;
    const detail = details[index];
    if (!detail) return card;
    const backdrop = backdropFromDetail(detail);
    if (!backdrop) return card;
    return { ...card, backdrop };
  });
}

export async function resolveEpisodeSources(params: {
  title: string;
  titleEn?: string | null;
  episode: number;
  shikimoriId?: string | number | null;
  kinopoiskId?: string | number | null;
  /** Prefer strict AniLibria release id over fuzzy title search. */
  anilibriaId?: string | number | null;
  /** Admin pin: Kodik title/serial id when fuzzy search fails. */
  kodikId?: string | number | null;
  /** SSR already loaded AniLibria by id — only collect secondary providers. */
  skipAnilibria?: boolean;
  /** Shikimori/media kind — rejects franchise movie↔TV swaps on AniLibria. */
  kind?: string | null;
  /** Premiere year for franchise disambiguation. */
  year?: number | null;
  /** Restrict search to specific providers (comma-separated). */
  providers?: string | null;
}): Promise<AnicliResolve> {
  const q = new URLSearchParams({
    title: params.title,
    episode: String(params.episode),
  });
  if (params.titleEn) q.set("title_en", params.titleEn);
  if (params.shikimoriId != null && String(params.shikimoriId)) {
    q.set("shikimori_id", String(params.shikimoriId));
  }
  if (params.kinopoiskId != null && String(params.kinopoiskId)) {
    q.set("kinopoisk_id", String(params.kinopoiskId));
  }
  if (params.anilibriaId != null && String(params.anilibriaId)) {
    q.set("anilibria_id", String(params.anilibriaId));
  }
  if (params.kodikId != null && String(params.kodikId).trim()) {
    q.set("kodik_id", String(params.kodikId).trim());
  }
  if (params.kind) q.set("kind", String(params.kind));
  if (params.year != null && Number.isFinite(Number(params.year))) {
    q.set("year", String(Math.trunc(Number(params.year))));
  }
  if (params.skipAnilibria) q.set("skip_anilibria", "true");
  if (params.providers) q.set("providers", params.providers);

  try {
    // Longer budget so parallel Alloha∥Collaps∥Kodik can finish; bridge cancels stragglers.
    return await anicliFetch<AnicliResolve>(`/resolve?${q.toString()}`, {
      fresh: true,
      timeoutMs: 15000,
    });
  } catch (err) {
    reportBridgeFailure("/resolve", err);
    return { found: false, sources: [], error: BRIDGE_UNAVAILABLE };
  }
}

export async function fetchAnicliOngoing(): Promise<AnicliReleaseCard[]> {
  try {
    const data = await anicliFetch<{ results: AnicliReleaseCard[] }>("/ongoing");
    return (data.results || []).map(normalizeCard);
  } catch (err) {
    reportBridgeFailure("/ongoing", err);
    return [];
  }
}

export async function fetchUnifiedCatalog(opts?: {
  page?: number;
  limit?: number;
  refresh?: boolean;
  q?: string;
  genre?: string | string[];
  sort?: string;
  order?: "asc" | "desc" | string;
}): Promise<{ results: AnicliReleaseCard[]; meta?: Record<string, unknown> }> {
  const page = opts?.page ?? 1;
  const limit = Math.min(Math.max(opts?.limit ?? 36, 1), 48);
  const q = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (opts?.refresh) q.set("refresh", "true");
  if (opts?.q?.trim()) q.set("q", opts.q.trim());
  const genre = Array.isArray(opts?.genre)
    ? opts.genre.filter(Boolean).join(",")
    : opts?.genre?.trim();
  if (genre) q.set("genre", genre);
  if (opts?.sort) q.set("sort", opts.sort);
  if (opts?.order) q.set("order", opts.order);
  try {
    // Warm bridge disk cache — longer Next revalidate avoids hammering :5055 on 1GB VMs.
    const data = await anicliFetch<{
      results: AnicliReleaseCard[];
      meta?: Record<string, unknown>;
    }>(
      `/catalog/unified?${q}`,
      opts?.refresh
        ? { fresh: true, timeoutMs: 20000 }
        : { revalidate: 300, timeoutMs: 10000 },
    );
    return {
      results: (data.results || []).map(normalizeCard),
      meta: data.meta,
    };
  } catch (err) {
    reportBridgeFailure("/catalog/unified", err);
    return { results: [] };
  }
}

export async function fetchUnifiedSearch(
  query: string,
  limit = 42,
  opts?: { genre?: string | string[]; sort?: string; order?: string },
): Promise<AnicliReleaseCard[]> {
  try {
    // Title search must hit /search/unified — /catalog/unified is browse-only and
    // often returns [] for the same `q` (dead-AL recovery / related rails).
    const q = new URLSearchParams({
      q: query,
      page: "1",
      limit: String(Math.min(Math.max(limit, 1), 48)),
    });
    const genre = Array.isArray(opts?.genre)
      ? opts.genre.filter(Boolean).join(",")
      : opts?.genre?.trim();
    if (genre) q.set("genre", genre);
    if (opts?.sort) q.set("sort", opts.sort);
    if (opts?.order) q.set("order", opts.order);
    const data = await anicliFetch<{ results: AnicliReleaseCard[] }>(
      `/search/unified?${q}`,
      { revalidate: 60, timeoutMs: 4000 },
    );
    return (data.results || []).map(normalizeCard);
  } catch (err) {
    reportBridgeFailure("/search/unified", err);
    return [];
  }
}

export async function fetchProviderLookup(
  provider: CatalogSlugSource,
  id: string,
  titleHint?: string,
): Promise<AnicliReleaseCard | null> {
  if (provider === "anilibria" || provider === "shikimori") return null;
  const q = new URLSearchParams();
  if (titleHint) q.set("title_hint", titleHint);
  const qs = q.toString();
  try {
    // Metadata lookups are safe to cache briefly — avoids cold bridge on every SSR.
    const card = await anicliFetch<AnicliReleaseCard>(
      `/lookup/${provider}/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`,
      { revalidate: 120, timeoutMs: 6000 },
    );
    return normalizeCard(card);
  } catch (err) {
    reportBridgeFailure(`/lookup/${provider}`, err);
    return null;
  }
}

export async function fetchAnicliCatalog(opts?: {
  page?: number;
  limit?: number;
  sorting?: string;
}): Promise<AnicliReleaseCard[]> {
  const page = opts?.page ?? 1;
  const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 50);
  const sorting = opts?.sorting ?? "RATING_DESC";
  const q = new URLSearchParams({
    page: String(page),
    limit: String(limit),
    sorting,
  });
  try {
    const data = await anicliFetch<{ results: AnicliReleaseCard[] }>(`/catalog?${q}`);
    return (data.results || []).map(normalizeCard);
  } catch (err) {
    reportBridgeFailure("/catalog", err);
    return [];
  }
}

/** Popular AniLibria releases via catalog `RATING_DESC` (max 50 per page). */
export async function fetchAnicliTop(limit = 100): Promise<AnicliReleaseCard[]> {
  const out: AnicliReleaseCard[] = [];
  const pageSize = 50;
  let page = 1;
  while (out.length < limit && page <= 4) {
    const batch = await fetchAnicliCatalog({
      page,
      limit: pageSize,
      sorting: "RATING_DESC",
    });
    if (!batch.length) break;
    out.push(...batch);
    if (batch.length < pageSize) break;
    page += 1;
  }
  return out.slice(0, limit);
}

export async function fetchAnicliSearch(query: string): Promise<AnicliReleaseCard[]> {
  try {
    const data = await anicliFetch<{ results: AnicliReleaseCard[] }>(
      `/search?q=${encodeURIComponent(query)}`,
    );
    return (data.results || []).map(normalizeCard);
  } catch (err) {
    reportBridgeFailure("/search", err);
    return [];
  }
}

export async function fetchAnicliRelease(id: number | string): Promise<AnicliReleaseDetail | null> {
  try {
    // Episode lists change slowly — 2m cache cuts anime SSR bridge storms.
    const detail = await anicliFetch<AnicliReleaseDetail>(`/release/${id}`, {
      revalidate: 120,
      timeoutMs: 6000,
    });
    return {
      ...detail,
      release: normalizeCard(detail.release),
      episodes: (detail.episodes || []).map((ep) => ({
        ...ep,
        preview: absolutePoster(ep.preview) ?? ep.preview ?? null,
      })),
    };
  } catch (err) {
    reportBridgeFailure(`/release/${id}`, err);
    return null;
  }
}

const ANILIBERTY_API =
  process.env.ANILIBERTY_API_URL ||
  process.env.NEXT_PUBLIC_ANILIBRIA_CDN ||
  "https://aniliberty.top";

type AnilibertyFranchiseRelease = {
  sort_order?: number | null;
  release_id?: number | null;
  release?: {
    id?: number;
    type?: { value?: string | null; description?: string | null } | null;
    year?: number | null;
    name?: { main?: string | null; english?: string | null } | null;
    poster?: { src?: string | null; preview?: string | null } | null;
    is_ongoing?: boolean | null;
    episodes_total?: number | null;
  } | null;
};

type AnilibertyFranchise = {
  franchise_releases?: AnilibertyFranchiseRelease[] | null;
};

function franchiseReleaseToCard(row: AnilibertyFranchiseRelease): AnicliReleaseCard | null {
  const rel = row.release;
  const id = rel?.id ?? row.release_id;
  if (id == null) return null;
  const poster = absolutePoster(rel?.poster?.src || rel?.poster?.preview);
  return normalizeCard({
    id,
    title: rel?.name?.main || undefined,
    title_en: rel?.name?.english || undefined,
    year: rel?.year ?? undefined,
    type: rel?.type?.value || undefined,
    is_ongoing: Boolean(rel?.is_ongoing),
    episodes_total: rel?.episodes_total ?? undefined,
    poster,
    primary_provider: "anilibria",
    providers: ["anilibria"],
  });
}

/**
 * Soft-fetch AniLiberty franchise members for a release.
 * Never throws; empty when the endpoint 404s or is unavailable.
 */
export async function softFetchAnilibriaFranchise(
  releaseId: number | string,
): Promise<AnicliReleaseCard[]> {
  const id = String(releaseId || "").trim();
  if (!id || !/^\d+$/.test(id)) return [];

  try {
    const res = await fetch(
      `${ANILIBERTY_API}/api/v1/anime/franchises/release/${encodeURIComponent(id)}`,
      {
        headers: { Accept: "application/json" },
        next: { revalidate: 3600 },
      },
    );
    if (!res.ok) return [];
    const data = (await res.json()) as AnilibertyFranchise[] | AnilibertyFranchise;
    const franchises = Array.isArray(data) ? data : data ? [data] : [];
    const byId = new Map<string, AnicliReleaseCard>();
    for (const fr of franchises) {
      const rows = [...(fr.franchise_releases || [])].sort(
        (a, b) => (a.sort_order || 0) - (b.sort_order || 0),
      );
      for (const row of rows) {
        const card = franchiseReleaseToCard(row);
        if (!card) continue;
        if (String(card.id) === id) continue;
        byId.set(String(card.id), card);
      }
    }
    return Array.from(byId.values());
  } catch {
    return [];
  }
}

/** Prefer related/franchise arrays already present on a release card. */
export function relatedFromReleaseCard(
  release: AnicliReleaseCard | null | undefined,
): AnicliReleaseCard[] {
  if (!release) return [];
  const rows = [...(release.related || []), ...(release.franchise || [])];
  const byId = new Map<string, AnicliReleaseCard>();
  for (const card of rows) {
    const normalized = normalizeCard(card);
    const key = String(normalized.id);
    if (!key || key === String(release.id)) continue;
    byId.set(key, normalized);
  }
  return Array.from(byId.values());
}

/** Browser-safe HLS URL via same-origin proxy (fixes CORS). */
export { proxiedHlsUrl } from "@/lib/media";

function episodeOrdinal(ep: AnicliEpisode): number {
  const raw = ep.ordinal_raw ?? ep.ordinal;
  const n = typeof raw === "string" ? Number(String(raw).trim()) : Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

export function matchReleaseEpisode(
  detail: AnicliReleaseDetail,
  episode: number,
): AnicliEpisode | undefined {
  const target = Number(episode);
  if (!Number.isFinite(target)) return undefined;
  return (
    detail.episodes.find((e) => episodeOrdinal(e) === target) ||
    detail.episodes.find((e) => Math.floor(episodeOrdinal(e)) === target)
  );
}

/** Honest episode count from release metadata + loaded episode list. */
export function episodesTotalFromDetail(detail: AnicliReleaseDetail): number {
  const ordinals = detail.episodes
    .map(episodeOrdinal)
    .filter((n) => Number.isFinite(n) && n > 0);
  const maxOrd = ordinals.length ? Math.max(...ordinals) : 0;
  return Math.max(detail.release.episodes_total || 0, maxOrd, ordinals.length);
}

export function episodeSourcesFromRelease(
  detail: AnicliReleaseDetail,
  episode: number,
): AnicliSource[] {
  const ep = matchReleaseEpisode(detail, episode);
  if (!ep) return [];

  const sources: AnicliSource[] = [];
  const push = (quality: number, url?: string | null) => {
    if (!url) return;
    sources.push({
      provider: "anilibria",
      label: `AniLibria ${quality}p`,
      quality,
      type: "m3u8",
      hlsUrl: url,
      voiceLabel: "AniLibria",
      translation: "AniLibria",
      opening: ep.opening,
      ending: ep.ending,
    });
  };
  push(1080, ep.hls_1080);
  push(720, ep.hls_720);
  push(480, ep.hls_480);
  return sources;
}

export async function checkAnicliHealth(): Promise<boolean> {
  try {
    const data = await anicliFetch<{ ok?: boolean }>("/health");
    return Boolean(data.ok);
  } catch {
    return false;
  }
}

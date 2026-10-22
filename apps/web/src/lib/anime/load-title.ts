import { cache } from "react";
import {
  anicliToAnime,
  fetchAnicliRelease,
  fetchProviderLookup,
  parseCatalogSlug,
  type AnicliReleaseCard,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import {
  loadProviderPlayable,
  recordEpisodeSpans,
  spanKey,
} from "@/lib/watch/episode-spans";
import {
  selectableEpisodesTotal,
  shouldEnrichEpisodeCeilingFromSecondaries,
} from "@/lib/watch/sources";
import {
  fetchAnimeById,
  softFetchAnimeByTitles,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

const SLUG_PREFIX: Record<string, string> = {
  kodik: "kd",
  alloha: "ah",
  collaps: "cl",
  animevost: "av",
};

function enrichFromShiki(anime: ShikimoriAnime, shiki: ShikimoriAnime | null | undefined) {
  if (!shiki) return;
  if (anime.score == null && shiki.score != null) {
    const n = Number(shiki.score);
    if (Number.isFinite(n) && n > 0) anime.score = n;
  }
  if (!anime.genres?.length && shiki.genres?.length) {
    anime.genres = shiki.genres;
  }
}

function cardShikimoriId(card: AnicliReleaseCard | null | undefined): string | null {
  if (card?.shikimori_id == null) return null;
  const sid = String(card.shikimori_id).trim();
  return /^\d+$/.test(sid) ? sid : null;
}

function premiereYear(
  anime: ShikimoriAnime,
  card?: AnicliReleaseCard | null,
): number | null {
  const fromCard = Number(card?.year);
  if (Number.isFinite(fromCard) && fromCard > 1900) return fromCard;
  const fromSeason = Number(String(anime.season || "").replace(/[^\d]/g, "").slice(0, 4));
  if (Number.isFinite(fromSeason) && fromSeason > 1900) return fromSeason;
  return null;
}

/**
 * Last episode a secondary provider (Kodik/Alloha/Collaps) can play, from the
 * span store. Covers both the long-runner short pack (AniLibria One Piece 12
 * vs Kodik 1000+) and a lagging ongoing (Edgerunners 2: AniLibria 2 vs Kodik 10).
 */
function titleProviderPlayable(opts: {
  anime: ShikimoriAnime;
  key: string | null;
  release?: AnicliReleaseCard | null;
  isOngoing: boolean;
  /** Primary list looks short next to Shikimori (long-runner pack). */
  primaryLooksShort?: boolean;
}): Promise<number> {
  return loadProviderPlayable({
    key: opts.key,
    isOngoing: opts.isOngoing,
    probe: opts.isOngoing || Boolean(opts.primaryLooksShort),
    title: opts.anime.russian || opts.anime.name,
    titleEn: opts.anime.name,
    kind: opts.anime.kind,
    year: premiereYear(opts.anime, opts.release),
  });
}

/** Prefer known id / skip title search when card already has score+genres. */
async function softEnrichShiki(
  anime: ShikimoriAnime,
  card: AnicliReleaseCard | null | undefined,
  titles: (string | null | undefined)[],
): Promise<ShikimoriAnime | null> {
  const knownId = cardShikimoriId(card);
  if (knownId) {
    try {
      return await fetchAnimeById(knownId);
    } catch {
      return null;
    }
  }
  const needsMeta =
    anime.score == null || !anime.genres?.length || Boolean(card?.is_ongoing);
  if (!needsMeta) return null;
  return softFetchAnimeByTitles(titles);
}

export type LoadedAnimeTitle = {
  anime: ShikimoriAnime;
  numericId: number;
  episodeCount: number;
  source: CatalogSlugSource;
  releaseId: string;
  release?: AnicliReleaseCard | null;
  shikimoriId?: string | null;
};

/** Dedupes generateMetadata + page double-load within one request. */
export const loadAnimeTitle = cache(async function loadAnimeTitle(
  slug: string,
): Promise<LoadedAnimeTitle | null> {
  const parsed = parseCatalogSlug(slug);
  if (!parsed) return null;

  if (parsed.source === "anilibria") {
    const detail = await fetchAnicliRelease(parsed.id);
    if (!detail?.release) return null;
    const anime = anicliToAnime(detail.release);
    const shiki = await softEnrichShiki(anime, detail.release, [
      detail.release.title_en,
      detail.release.title,
      anime.name,
      anime.russian,
    ]);
    enrichFromShiki(anime, shiki);

    const fromEps = detail.episodes
      .map((e) => Number(e.ordinal_raw ?? e.ordinal))
      .filter((n) => Number.isFinite(n) && n > 0);
    const isOngoing =
      shiki?.status === "ongoing" ||
      shiki?.status === "airing" ||
      Boolean(detail.release.is_ongoing);
    const shikimoriId =
      cardShikimoriId(detail.release) ||
      (shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : null);
    const key = spanKey(shikimoriId, `al${parsed.id}`);
    if (fromEps.length) {
      recordEpisodeSpans(key, { anilibria: Math.max(...fromEps) });
    }
    const providerPlayable = await titleProviderPlayable({
      anime,
      key,
      release: detail.release,
      isOngoing,
      primaryLooksShort:
        !fromEps.length ||
        shouldEnrichEpisodeCeilingFromSecondaries({
          providerOrdinalMax: Math.max(...fromEps),
          shikimoriAired: shiki?.episodesAired,
          shikimoriTotal: shiki?.episodes,
        }),
    });
    const episodeCount = selectableEpisodesTotal({
      shikimoriAired: shiki?.episodesAired,
      shikimoriTotal: shiki?.episodes,
      isOngoing,
      declared: detail.release.episodes_total,
      availableOrdinals: fromEps,
      providerPlayable,
      playable: false,
      requestedEpisode: 0,
    });
    return {
      anime,
      numericId: Number(parsed.id),
      episodeCount,
      source: parsed.source,
      releaseId: parsed.id,
      release: detail.release,
      shikimoriId,
    };
  }

  if (
    parsed.source === "animevost" ||
    parsed.source === "kodik" ||
    parsed.source === "alloha" ||
    parsed.source === "collaps"
  ) {
    const card = await fetchProviderLookup(parsed.source, parsed.id, parsed.titleHint);
    if (!card) return null;
    const anime = anicliToAnime(card);
    const shiki = await softEnrichShiki(anime, card, [
      card.title_en,
      card.title,
      anime.name,
      anime.russian,
    ]);
    enrichFromShiki(anime, shiki);
    const isOngoing =
      shiki?.status === "ongoing" ||
      shiki?.status === "airing" ||
      Boolean(card.is_ongoing);
    const shikimoriId =
      cardShikimoriId(card) ||
      (shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : null);
    const providerPlayable = await titleProviderPlayable({
      anime,
      key: spanKey(shikimoriId, `${SLUG_PREFIX[parsed.source] ?? "xx"}${parsed.id}`),
      release: card,
      isOngoing,
      primaryLooksShort: !card.episodes_total,
    });
    const episodeCount = selectableEpisodesTotal({
      shikimoriAired: shiki?.episodesAired,
      shikimoriTotal: shiki?.episodes,
      isOngoing,
      declared: card.episodes_total,
      providerPlayable,
      playable: false,
      requestedEpisode: 0,
    });
    return {
      anime,
      numericId: Number(parsed.id) || 0,
      episodeCount,
      source: parsed.source,
      releaseId: parsed.id,
      release: card,
      shikimoriId,
    };
  }

  const anime = await fetchAnimeById(parsed.id);
  if (!anime) return null;
  const providerPlayable = await titleProviderPlayable({
    anime,
    key: spanKey(parsed.id),
    isOngoing: anime.status === "ongoing" || anime.status === "airing",
    // No catalog card behind a bare Shikimori slug — we know nothing playable.
    primaryLooksShort: true,
  });
  return {
    anime,
    numericId: Number(parsed.id),
    // Players first; Shikimori counts only while no provider span is known yet.
    episodeCount: providerPlayable || anime.episodesAired || anime.episodes || 0,
    source: parsed.source,
    releaseId: parsed.id,
    shikimoriId: parsed.id,
  };
});

export function needsHentaiAgeConfirm(anime: Pick<ShikimoriAnime, "genres">): boolean {
  return Boolean(
    anime.genres?.some((g) => {
      const n = `${g.russian || ""} ${g.name || ""}`.toLowerCase();
      return n.includes("хентай") || n.includes("hentai");
    }),
  );
}

export function displayAnimeScore(score?: number | null): string | null {
  if (score == null) return null;
  const n = Number(score);
  if (!Number.isFinite(n) || n <= 0) return null;
  return n.toFixed(1);
}

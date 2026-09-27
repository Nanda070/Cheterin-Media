import { cache } from "react";
import {
  anicliToAnime,
  fetchAnicliRelease,
  fetchProviderLookup,
  parseCatalogSlug,
  type AnicliReleaseCard,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import { selectableEpisodesTotal } from "@/lib/watch/sources";
import {
  fetchAnimeById,
  softFetchAnimeByTitles,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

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
    const episodeCount = selectableEpisodesTotal({
      shikimoriAired: shiki?.episodesAired,
      shikimoriTotal: shiki?.episodes,
      isOngoing:
        shiki?.status === "ongoing" ||
        shiki?.status === "airing" ||
        Boolean(detail.release.is_ongoing),
      declared: detail.release.episodes_total,
      availableOrdinals: fromEps,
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
      shikimoriId:
        cardShikimoriId(detail.release) ||
        (shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : null),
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
    const episodeCount = selectableEpisodesTotal({
      shikimoriAired: shiki?.episodesAired,
      shikimoriTotal: shiki?.episodes,
      isOngoing:
        shiki?.status === "ongoing" ||
        shiki?.status === "airing" ||
        Boolean(card.is_ongoing),
      declared: card.episodes_total,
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
      shikimoriId:
        cardShikimoriId(card) ||
        (shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : null),
    };
  }

  const anime = await fetchAnimeById(parsed.id);
  if (!anime) return null;
  return {
    anime,
    numericId: Number(parsed.id),
    episodeCount: anime.episodesAired || anime.episodes || 0,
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

import { notFound } from "next/navigation";
import { WatchPlayer } from "@/components/watch-player";
import {
  anicliToAnime,
  checkAnicliHealth,
  episodeSourcesFromRelease,
  episodesTotalFromDetail,
  fetchAnicliRelease,
  fetchProviderLookup,
  parseCatalogSlug,
  resolveEpisodeSources,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import {
  animePoster,
  animeSlug,
  animeTitle,
  fetchAnimeById,
  softFetchAnimeByTitles,
} from "@/lib/shikimori/client";
import {
  honestEpisodesTotal,
  resolveWithTimeout,
  toWatchSources,
  type WatchResolveQuery,
} from "@/lib/watch/sources";

const SECONDARY: CatalogSlugSource[] = ["animevost", "kodik", "alloha", "collaps"];

/** Don't block TTFB on slow multi-provider merge; client finishes via /api/watch/resolve. */
const RESOLVE_SSR_BUDGET_MS = 2200;

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; episode: string }>;
  searchParams: Promise<{ room?: string }>;
}) {
  const { slug, episode: episodeRaw } = await params;
  const sp = await searchParams;
  const roomCode = sp.room?.trim().toUpperCase() || undefined;
  const parsed = parseCatalogSlug(slug);
  const episode = Number(episodeRaw);
  if (!parsed || !Number.isFinite(episode) || episode < 1) notFound();

  if (parsed.source === "anilibria") {
    const [bridgeOk, detail] = await Promise.all([
      checkAnicliHealth(),
      fetchAnicliRelease(parsed.id),
    ]);
    if (!detail?.release) notFound();

    const anime = anicliToAnime(detail.release);
    const title = animeTitle(anime);
    const poster = animePoster(anime);
    const canonicalSlug = animeSlug(anime);
    // Soft-map Shikimori for full aired counts on long-runners (AniLibria may only have a few).
    const shiki = await softFetchAnimeByTitles([
      detail.release.title_en,
      detail.release.title,
      anime.name,
      anime.russian,
    ]);
    // Fast path: local AniLibria HLS only — other providers load client-side.
    const sources = toWatchSources(episodeSourcesFromRelease(detail, episode));
    const fromEps = detail.episodes
      .map((e) => Number(e.ordinal_raw ?? e.ordinal))
      .filter((n) => Number.isFinite(n) && n > 0);
    const episodesTotal = honestEpisodesTotal({
      declared: Math.max(
        detail.release.episodes_total || 0,
        episodesTotalFromDetail(detail),
        shiki?.episodesAired || 0,
        shiki?.episodes || 0,
      ),
      availableOrdinals: fromEps,
      playable: sources.length > 0,
      requestedEpisode: episode,
    });

    const resolveQuery: WatchResolveQuery | undefined = bridgeOk
      ? {
          title,
          titleEn: anime.name,
          episode,
          shikimoriId:
            shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : undefined,
          anilibriaId: parsed.id,
          // SSR already loaded this release by id — only collect secondaries.
          // Critical for high episode #s (One Piece 1064): AniLibria may only
          // have a few eps while Kodik has the rest via shikimori_id.
          skipAnilibria: true,
        }
      : undefined;

    return (
      <WatchPlayer
        shikimoriId={Number(shiki?.id) || Number(parsed.id)}
        slug={canonicalSlug}
        title={title}
        poster={poster}
        episode={episode}
        episodesTotal={episodesTotal}
        sources={sources}
        bridgeOk={bridgeOk}
        roomCode={roomCode}
        resolveQuery={resolveQuery}
      />
    );
  }

  if (SECONDARY.includes(parsed.source)) {
    const [bridgeOk, card] = await Promise.all([
      checkAnicliHealth(),
      fetchProviderLookup(parsed.source, parsed.id, parsed.titleHint),
    ]);
    if (!card) notFound();

    const anime = anicliToAnime(card);
    const title = animeTitle(anime);
    const poster = animePoster(anime);
    const canonicalSlug = animeSlug(anime);

    const resolveQuery: WatchResolveQuery = {
      title,
      titleEn: anime.name,
      episode,
      shikimoriId: card.shikimori_id || undefined,
    };

    const resolved = bridgeOk
      ? await resolveWithTimeout(
          resolveEpisodeSources(resolveQuery),
          RESOLVE_SSR_BUDGET_MS,
        )
      : null;

    const sources = toWatchSources(resolved?.sources || []);
    const episodesTotal = honestEpisodesTotal({
      declared: Math.max(
        card.episodes_total || 0,
        resolved?.release?.episodes_total || 0,
        resolved?.episodes_total || 0,
      ),
      availableOrdinals: resolved?.episodes_available || [],
      playable: sources.length > 0,
      requestedEpisode: episode,
    });

    return (
      <WatchPlayer
        shikimoriId={Number(card.shikimori_id) || 0}
        slug={canonicalSlug}
        title={title}
        poster={poster}
        episode={episode}
        episodesTotal={episodesTotal}
        sources={sources}
        bridgeOk={bridgeOk}
        roomCode={roomCode}
        resolveQuery={bridgeOk ? resolveQuery : undefined}
      />
    );
  }

  const [bridgeOk, anime] = await Promise.all([
    checkAnicliHealth(),
    fetchAnimeById(parsed.id),
  ]);
  if (!anime) notFound();

  const title = animeTitle(anime);
  const poster = animePoster(anime);
  const canonicalSlug = animeSlug(anime);
  const shikiTotal = anime.episodesAired || anime.episodes || 0;

  const resolveQuery: WatchResolveQuery = {
    title,
    titleEn: anime.name,
    episode,
    shikimoriId: parsed.id,
  };

  const resolved = bridgeOk
    ? await resolveWithTimeout(
        resolveEpisodeSources(resolveQuery),
        RESOLVE_SSR_BUDGET_MS,
      )
    : null;

  const sources = toWatchSources(resolved?.sources || []);
  const episodesTotal = honestEpisodesTotal({
    declared: Math.max(
      shikiTotal,
      resolved?.release?.episodes_total || 0,
      resolved?.episodes_total || 0,
    ),
    availableOrdinals: resolved?.episodes_available || [],
    playable: sources.length > 0,
    requestedEpisode: episode,
  });

  return (
    <WatchPlayer
      shikimoriId={Number(parsed.id)}
      slug={canonicalSlug}
      title={title}
      poster={poster}
      episode={episode}
      episodesTotal={episodesTotal}
      sources={sources}
      bridgeOk={bridgeOk}
      roomCode={roomCode}
      resolveQuery={bridgeOk ? resolveQuery : undefined}
    />
  );
}

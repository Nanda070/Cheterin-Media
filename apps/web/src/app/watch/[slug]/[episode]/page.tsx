import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { EpisodeComments } from "@/components/episode-comments";
import { PlayerMegaExtras } from "@/components/player-mega-extras";
import { WatchPlayer } from "@/components/watch-player";
import {
  anicliToAnime,
  checkAnicliHealth,
  episodeSourcesFromRelease,
  fetchAnicliRelease,
  fetchProviderLookup,
  parseCatalogSlug,
  preferNavigableCatalogSlug,
  resolveEpisodeSources,
  type CatalogSlugSource,
} from "@/lib/anicli/client";
import { resolveSlugRedirect as resolveCatalogSlugRedirect } from "@/lib/catalog/aliases";
import { recoverCanonicalSlugFromDeadProvider } from "@/lib/catalog/recover-anilibria";
import { getCurrentUser } from "@/lib/auth/session";
import { getAbSubjectId } from "@/lib/features/ab-subject";
import { isFeatureEnabledForSubject } from "@/lib/features/flags";
import {
  animePoster,
  animeSlug,
  animeTitle,
  animeYear,
  fetchAnimeById,
  softFetchAnimeByTitles,
  stripShikiMarkup,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";
import { absolutePublicUrl } from "@/lib/site-url";
import {
  buildVideoObjectJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld";
import { buildContentMetadata } from "@/lib/seo/page-metadata";
import {
  loadProviderPlayable,
  readEpisodeSpan,
  recordEpisodeSpans,
  spanKey,
  spansFromResolve,
} from "@/lib/watch/episode-spans";
import {
  episodeWithinShikimoriBounds,
  resolveWithTimeout,
  selectableEpisodesTotal,
  toWatchSources,
  type WatchResolveQuery,
} from "@/lib/watch/sources";

const SECONDARY: CatalogSlugSource[] = ["animevost", "kodik", "alloha", "collaps"];

/** Don't block TTFB on slow multi-provider merge; client finishes via /api/watch/resolve. */
const RESOLVE_SSR_BUDGET_MS = 2200;

function shikimoriEpisodeLimit(
  shikiAired: number,
  opts?: { isOngoing?: boolean; shikiTotal?: number },
): number | undefined {
  // Ongoing only — stale released `episodesAired` (Shippuuden: 58) must not
  // cap the player when the release already has hundreds of episodes.
  if (opts?.isOngoing) return shikiAired > 0 ? shikiAired : undefined;
  return undefined;
}

function enrichGenres(anime: ShikimoriAnime, shiki: ShikimoriAnime | null | undefined) {
  if (!anime.genres?.length && shiki?.genres?.length) {
    anime.genres = shiki.genres;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; episode: string }>;
}): Promise<Metadata> {
  const { slug, episode: episodeRaw } = await params;
  const parsed = parseCatalogSlug(slug);
  const episode = Number(episodeRaw);
  if (!parsed || !Number.isFinite(episode)) {
    return { title: "Смотреть" };
  }

  let title = "Смотреть";
  let poster: string | null = null;
  let description = `Серия ${episode} на ChetMedia`;
  let canonicalSlug = slug;

  if (parsed.source === "anilibria") {
    const detail = await fetchAnicliRelease(parsed.id);
    if (detail?.release) {
      const anime = anicliToAnime(detail.release);
      title = `${animeTitle(anime)} · серия ${episode}`;
      poster = animePoster(anime);
      description =
        (anime.description
          ? stripShikiMarkup(anime.description).slice(0, 160)
          : null) || description;
      canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
    }
  } else if (parsed.source === "shikimori" || /^\d+$/.test(parsed.id)) {
    const anime = await fetchAnimeById(parsed.id);
    if (anime) {
      title = `${animeTitle(anime)} · серия ${episode}`;
      poster = animePoster(anime);
      description =
        (anime.description
          ? stripShikiMarkup(anime.description).slice(0, 160)
          : null) || description;
      canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
    }
  }

  const image = poster ? absolutePublicUrl(poster) : null;
  return buildContentMetadata({
    title,
    description,
    canonicalPath: `/watch/${canonicalSlug}/${episode}`,
    image,
    ogType: "video.other",
  });
}

function WatchShell({
  shikimoriId,
  slug,
  title,
  poster,
  episode,
  episodesTotal,
  episodeLimit,
  sources,
  bridgeOk,
  roomCode,
  resolveQuery,
  loggedIn,
  providerOrderV2,
}: {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
  episode: number;
  episodesTotal: number;
  /** Confirmed aired upper bound, passed to client-side provider enrichment. */
  episodeLimit?: number;
  sources: ReturnType<typeof toWatchSources>;
  bridgeOk: boolean;
  roomCode?: string;
  resolveQuery?: WatchResolveQuery;
  loggedIn: boolean;
  providerOrderV2?: boolean;
}) {
  const imageAbs = poster ? absolutePublicUrl(poster) : null;
  const description = `Серия ${episode} — ${title} на ChetMedia`;
  return (
    <>
      <JsonLd
        data={buildVideoObjectJsonLd({
          name: `${title} · серия ${episode}`,
          description,
          image: imageAbs,
          urlPath: `/watch/${slug}/${episode}`,
          seriesName: title,
          episodeNumber: episode,
          seriesUrlPath: `/anime/${slug}`,
        })}
      />
      <WatchPlayer
        /* Remount on title change only — episode soft-nav must keep the same
           shell so document fullscreen survives «Следующая серия». */
        key={slug}
        shikimoriId={shikimoriId}
        slug={slug}
        title={title}
        poster={poster}
        episode={episode}
        episodesTotal={episodesTotal}
        episodeLimit={episodeLimit}
        sources={sources}
        bridgeOk={bridgeOk}
        roomCode={roomCode}
        resolveQuery={resolveQuery}
        providerOrderV2={providerOrderV2}
      />
      <PlayerMegaExtras slug={slug} episode={episode} />
      <div className="page-wrap pb-10">
        <EpisodeComments
          shikimoriId={shikimoriId}
          episode={episode}
          slug={slug}
          loggedIn={loggedIn}
        />
      </div>
    </>
  );
}

export default async function WatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; episode: string }>;
  searchParams: Promise<{ room?: string; t?: string }>;
}) {
  const { slug, episode: episodeRaw } = await params;
  const sp = await searchParams;
  // A17: redirects keep ?room= and ?t= so room joins / deep links survive.
  const carry = new URLSearchParams();
  if (sp.room) carry.set("room", sp.room);
  if (sp.t) carry.set("t", sp.t);
  const carryQs = carry.toString() ? `?${carry.toString()}` : "";
  const redirected = resolveCatalogSlugRedirect(slug);
  if (redirected && redirected !== slug) {
    permanentRedirect(`/watch/${redirected}/${episodeRaw}${carryQs}`);
  }
  const roomCode = sp.room?.trim().toUpperCase() || undefined;
  const parsed = parseCatalogSlug(slug);
  const episode = Number(episodeRaw);
  if (!parsed || !Number.isFinite(episode) || episode < 1) notFound();

  const user = await getCurrentUser();
  const abSubject = await getAbSubjectId();
  const providerOrderV2 = isFeatureEnabledForSubject("new_player_ui", abSubject);

  if (parsed.source === "anilibria") {
    const [bridgeOk, detail] = await Promise.all([
      checkAnicliHealth(),
      fetchAnicliRelease(parsed.id),
    ]);
    if (!detail?.release) {
      // Delisted AniLibria id — redirect to Kodik/Shikimori so episode ceiling
      // and resolve use a live provider (ongoing ep lists stay accurate).
      const recovered = await recoverCanonicalSlugFromDeadProvider({
        titleHint: parsed.titleHint,
        deadSlug: slug,
      });
      if (recovered && recovered.slug !== slug) {
        permanentRedirect(`/watch/${recovered.slug}/${episode}${carryQs}`);
      }
      const hint = (parsed.titleHint || "Аниме").trim();
      const shiki = recovered?.shiki;
      const shikiAired = shiki?.episodesAired || 0;
      const shikiTotal = shiki?.episodes || 0;
      const isOngoing =
        shiki?.status === "ongoing" || shiki?.status === "airing";
      const providerPlayable = readEpisodeSpan(spanKey(shiki?.id))?.playable || 0;
      if (
        shiki &&
        !episodeWithinShikimoriBounds({
          shikimoriAired: shikiAired,
          shikimoriTotal: shikiTotal,
          episode,
          isOngoing: Boolean(isOngoing),
          providerPlayable,
        })
      ) {
        notFound();
      }
      // Fail-open: no player list yet — URL floor only; client resolve raises
      // to Kodik/AL max (never inflate with Shikimori aired alone).
      const episodesTotal = selectableEpisodesTotal({
        shikimoriAired: shikiAired,
        shikimoriTotal: shikiTotal,
        isOngoing: Boolean(isOngoing),
        providerPlayable,
        playable: false,
        requestedEpisode: episode,
      });
      return (
        <WatchShell
          shikimoriId={Number(shiki?.id) || 0}
          slug={slug}
          title={shiki ? animeTitle(shiki) : hint}
          poster={shiki ? animePoster(shiki) : undefined}
          episode={episode}
          episodesTotal={episodesTotal > 0 ? episodesTotal : Math.max(episode, 1)}
          episodeLimit={
            shiki
              ? shikimoriEpisodeLimit(shikiAired, {
                  isOngoing: Boolean(isOngoing),
                  shikiTotal,
                })
              : undefined
          }
          sources={[]}
          bridgeOk={bridgeOk}
          roomCode={roomCode}
          resolveQuery={{
            title: shiki ? animeTitle(shiki) : hint,
            titleEn: shiki?.name || hint,
            episode,
            shikimoriId:
              shiki?.id && /^\d+$/.test(String(shiki.id))
                ? String(shiki.id)
                : undefined,
            // Dead AL id — do not pin; let Kodik/Shiki resolve win.
          }}
          loggedIn={Boolean(user)}
          providerOrderV2={providerOrderV2}
        />
      );
    }

    const anime = anicliToAnime(detail.release);
    const title = animeTitle(anime);
    const poster = animePoster(anime);
    // Keep the URL that loaded — never swap to an Alloha hash slug (ahah…).
    const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
    // Prefer known shikimori_id (1h cache) over title search; skip when card is complete.
    const knownSid =
      detail.release.shikimori_id != null &&
      /^\d+$/.test(String(detail.release.shikimori_id))
        ? String(detail.release.shikimori_id)
        : null;
    const shiki = knownSid
      ? await fetchAnimeById(knownSid)
      : detail.release.episodes_total && anime.genres?.length && !detail.release.is_ongoing
        ? null
        : await softFetchAnimeByTitles([
            detail.release.title_en,
            detail.release.title,
            anime.name,
            anime.russian,
          ]);
    enrichGenres(anime, shiki);

    const shikiAired = shiki?.episodesAired || 0;
    const shikiTotal = shiki?.episodes || 0;
    const isOngoing =
      shiki?.status === "ongoing" ||
      shiki?.status === "airing" ||
      Boolean(detail.release.is_ongoing);
    const fromEps = detail.episodes
      .map((e) => Number(e.ordinal_raw ?? e.ordinal))
      .filter((n) => Number.isFinite(n) && n > 0);
    const alShikiId =
      knownSid || (shiki?.id && /^\d+$/.test(shiki.id) ? shiki.id : null);
    const alKey = spanKey(alShikiId, `al${parsed.id}`);
    if (fromEps.length) {
      recordEpisodeSpans(alKey, { anilibria: Math.max(...fromEps) });
    }
    // Same ceiling as the title page: AniLibria list ∪ Kodik/… playable span.
    const providerPlayable = await loadProviderPlayable({
      key: alKey,
      isOngoing,
      // Probe when the URL asks past the AniLibria list (it decides 404) or airing.
      probe: isOngoing || !fromEps.length || episode > Math.max(...fromEps),
      title: anime.russian || anime.name,
      titleEn: anime.name,
      kind: shiki?.kind || anime.kind,
      year: animeYear(shiki || {}) ?? animeYear(anime) ?? null,
    });
    // Provider may expose a new episode before Shikimori updates episodesAired.
    if (
      !episodeWithinShikimoriBounds({
        shikimoriAired: shikiAired,
        shikimoriTotal: shikiTotal,
        episode,
        isOngoing,
        availableOrdinals: fromEps,
        providerPlayable,
      })
    ) {
      notFound();
    }

    // Fast path: local AniLibria HLS only — other providers load client-side.
    const sources = toWatchSources(episodeSourcesFromRelease(detail, episode));
    const episodesTotal = selectableEpisodesTotal({
      shikimoriAired: shikiAired,
      shikimoriTotal: shikiTotal,
      isOngoing,
      declared: detail.release.episodes_total,
      availableOrdinals: fromEps,
      providerPlayable,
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
      <WatchShell
        shikimoriId={Number(shiki?.id) || Number(parsed.id)}
        slug={canonicalSlug}
        title={title}
        poster={poster}
        episode={episode}
        episodesTotal={episodesTotal}
        episodeLimit={shikimoriEpisodeLimit(shikiAired, {
          isOngoing,
          shikiTotal,
        })}
        sources={sources}
        bridgeOk={bridgeOk}
        roomCode={roomCode}
        resolveQuery={resolveQuery}
        loggedIn={Boolean(user)}
        providerOrderV2={providerOrderV2}
      />
    );
  }

  if (SECONDARY.includes(parsed.source)) {
    const [bridgeOk, card] = await Promise.all([
      checkAnicliHealth(),
      fetchProviderLookup(parsed.source, parsed.id, parsed.titleHint),
    ]);
    if (!card) {
      const recovered = await recoverCanonicalSlugFromDeadProvider({
        titleHint: parsed.titleHint,
        deadSlug: slug,
      });
      if (recovered && recovered.slug !== slug) {
        permanentRedirect(`/watch/${recovered.slug}/${episode}${carryQs}`);
      }
      const hint = (parsed.titleHint || "Аниме").trim();
      const shiki = recovered?.shiki;
      const shikiAired = shiki?.episodesAired || 0;
      const shikiTotal = shiki?.episodes || 0;
      const isOngoing =
        shiki?.status === "ongoing" || shiki?.status === "airing";
      const episodesTotal = selectableEpisodesTotal({
        shikimoriAired: shikiAired,
        shikimoriTotal: shikiTotal,
        isOngoing: Boolean(isOngoing),
        providerPlayable: readEpisodeSpan(spanKey(shiki?.id))?.playable || 0,
        playable: false,
        requestedEpisode: episode,
      });
      return (
        <WatchShell
          shikimoriId={Number(shiki?.id) || Number(parsed.id) || 0}
          slug={slug}
          title={shiki ? animeTitle(shiki) : hint}
          poster={shiki ? animePoster(shiki) : undefined}
          episode={episode}
          episodesTotal={episodesTotal > 0 ? episodesTotal : Math.max(episode, 1)}
          episodeLimit={
            shiki
              ? shikimoriEpisodeLimit(shikiAired, {
                  isOngoing: Boolean(isOngoing),
                  shikiTotal,
                })
              : undefined
          }
          sources={[]}
          bridgeOk={bridgeOk}
          roomCode={roomCode}
          resolveQuery={{
            title: shiki ? animeTitle(shiki) : hint,
            titleEn: shiki?.name || hint,
            episode,
            shikimoriId:
              shiki?.id && /^\d+$/.test(String(shiki.id))
                ? String(shiki.id)
                : /^\d+$/.test(parsed.id)
                  ? parsed.id
                  : undefined,
          }}
          loggedIn={Boolean(user)}
          providerOrderV2={providerOrderV2}
        />
      );
    }

    const anime = anicliToAnime(card);
    const knownSid =
      card.shikimori_id != null && /^\d+$/.test(String(card.shikimori_id))
        ? String(card.shikimori_id)
        : null;
    const shiki = knownSid
      ? await fetchAnimeById(knownSid)
      : await softFetchAnimeByTitles([
          card.title_en,
          card.title,
          anime.name,
          anime.russian,
        ]);
    enrichGenres(anime, shiki);

    const shikiAired = shiki?.episodesAired || 0;
    const shikiTotal = shiki?.episodes || 0;
    const isOngoing =
      shiki?.status === "ongoing" ||
      shiki?.status === "airing" ||
      Boolean(card.is_ongoing);
    if (
      !episodeWithinShikimoriBounds({
        shikimoriAired: shikiAired,
        shikimoriTotal: shikiTotal,
        episode,
        isOngoing,
      })
    ) {
      notFound();
    }

    const title = animeTitle(anime);
    const poster = animePoster(anime);
    // Lookup returns merged catalog cards (Alloha-primary). Prefer the
    // working request slug (…-kd62078) over a card-derived ahah… hash.
    const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));

    const resolveQuery: WatchResolveQuery = {
      title,
      titleEn: anime.name,
      episode,
      shikimoriId: card.shikimori_id || undefined,
      // Prefer Shikimori kind; fall back to provider type mapped in anicliToAnime.
      kind: shiki?.kind || anime.kind || undefined,
      year: animeYear(shiki || {}) ?? animeYear(anime) ?? undefined,
    };

    const resolved = bridgeOk
      ? await resolveWithTimeout(
          resolveEpisodeSources(resolveQuery),
          RESOLVE_SSR_BUDGET_MS,
        )
      : null;

    const sources = toWatchSources(resolved?.sources || []);
    const cardSpanKey = spanKey(card.shikimori_id || shiki?.id);
    const providerPlayable = Math.max(
      resolved ? recordEpisodeSpans(cardSpanKey, spansFromResolve(resolved)) : 0,
      readEpisodeSpan(cardSpanKey)?.playable || 0,
      Number(resolved?.episodes_playable) || 0,
    );
    const episodesTotal = selectableEpisodesTotal({
      shikimoriAired: shikiAired,
      shikimoriTotal: shikiTotal,
      isOngoing,
      declared: Math.max(
        card.episodes_total || 0,
        resolved?.release?.episodes_total || 0,
        resolved?.episodes_total || 0,
      ),
      availableOrdinals: resolved?.episodes_available || [],
      providerPlayable,
      playable: sources.length > 0,
      requestedEpisode: episode,
    });

    return (
      <WatchShell
        shikimoriId={Number(card.shikimori_id) || 0}
        slug={canonicalSlug}
        title={title}
        poster={poster}
        episode={episode}
        episodesTotal={episodesTotal}
        episodeLimit={shikimoriEpisodeLimit(shikiAired, {
          isOngoing,
          shikiTotal,
        })}
        sources={sources}
        bridgeOk={bridgeOk}
        roomCode={roomCode}
        resolveQuery={bridgeOk ? resolveQuery : undefined}
        loggedIn={Boolean(user)}
        providerOrderV2={providerOrderV2}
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
  const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
  // episodesAired is the Shikimori ground-truth for what has actually aired
  // on *ongoings*. Released totals may leave aired stale — use episodes too.
  const shikiAired = anime.episodesAired || 0;
  const shikiTotal = anime.episodes || 0;
  const isOngoing = anime.status === "ongoing" || anime.status === "airing";

  const resolveQuery: WatchResolveQuery = {
    title,
    titleEn: anime.name,
    episode,
    shikimoriId: parsed.id,
    kind: anime.kind || undefined,
    year: animeYear(anime),
  };

  const resolved = bridgeOk
    ? await resolveWithTimeout(
        resolveEpisodeSources(resolveQuery),
        RESOLVE_SSR_BUDGET_MS,
      )
    : null;

  const sources = toWatchSources(resolved?.sources || []);

  const resolvedProviderTotal = Math.max(
    resolved?.release?.episodes_total || 0,
    resolved?.episodes_total || 0,
  );
  const providerPlayable = Math.max(
    resolved ? recordEpisodeSpans(spanKey(parsed.id), spansFromResolve(resolved)) : 0,
    readEpisodeSpan(spanKey(parsed.id))?.playable || 0,
    Number(resolved?.episodes_playable) || 0,
  );
  if (
    !episodeWithinShikimoriBounds({
      shikimoriAired: shikiAired,
      shikimoriTotal: shikiTotal,
      episode,
      isOngoing,
      availableOrdinals: resolved?.episodes_available || [],
      providerPlayable,
    })
  ) {
    notFound();
  }

  const episodesTotal = selectableEpisodesTotal({
    shikimoriAired: shikiAired,
    shikimoriTotal: shikiTotal,
    isOngoing,
    declared: resolvedProviderTotal || anime.episodes || 0,
    availableOrdinals: resolved?.episodes_available || [],
    providerPlayable,
    playable: sources.length > 0,
    requestedEpisode: episode,
  });

  return (
    <WatchShell
      shikimoriId={Number(parsed.id)}
      slug={canonicalSlug}
      title={title}
      poster={poster}
      episode={episode}
      episodesTotal={episodesTotal}
      episodeLimit={shikimoriEpisodeLimit(shikiAired, {
        isOngoing,
        shikiTotal,
      })}
      sources={sources}
      bridgeOk={bridgeOk}
      roomCode={roomCode}
      resolveQuery={bridgeOk ? resolveQuery : undefined}
      loggedIn={Boolean(user)}
      providerOrderV2={providerOrderV2}
    />
  );
}

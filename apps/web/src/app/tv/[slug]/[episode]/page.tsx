import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { WatchPlayer } from "@/components/watch-player";
import { TvPlayerDock } from "@/components/tv/tv-player-dock";
import { loadAnimeTitle } from "@/lib/anime/load-title";
import {
  preferNavigableCatalogSlug,
  parseCatalogSlug,
} from "@/lib/anicli/client";
import { resolveSlugRedirect as resolveCatalogSlugRedirect } from "@/lib/catalog/aliases";
import { recoverCanonicalSlugFromDeadProvider } from "@/lib/catalog/recover-anilibria";
import {
  animePoster,
  animeSlug,
  animeTitle,
  animeYear,
} from "@/lib/shikimori/client";
import type { WatchResolveQuery, WatchSource } from "@/lib/watch/sources";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; episode: string }>;
}): Promise<Metadata> {
  const { slug, episode: episodeRaw } = await params;
  const loaded = await loadAnimeTitle(slug);
  const episode = Number(episodeRaw);
  if (!loaded || !Number.isFinite(episode)) {
    return { title: "TV · Смотреть", robots: { index: false, follow: false } };
  }
  return {
    title: `TV · ${animeTitle(loaded.anime)} · ${episode}`,
    robots: { index: false, follow: false },
  };
}

/**
 * TV watch: metadata SSR + client resolve via WatchPlayer.
 * Prefer HLS (WatchPlayer already merges providers); hide social chrome.
 */
export default async function TvWatchPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; episode: string }>;
  searchParams: Promise<{ room?: string; t?: string }>;
}) {
  const { slug, episode: episodeRaw } = await params;
  const sp = await searchParams;
  // X11: keep ?room= / ?t= across canonical-slug redirects.
  const carry = new URLSearchParams();
  if (sp.room) carry.set("room", sp.room);
  if (sp.t) carry.set("t", sp.t);
  const carryQs = carry.toString() ? `?${carry.toString()}` : "";
  const redirected = resolveCatalogSlugRedirect(slug);
  if (redirected && redirected !== slug) {
    permanentRedirect(`/tv/${redirected}/${episodeRaw}${carryQs}`);
  }

  const episode = Number(episodeRaw);
  if (!Number.isFinite(episode) || episode < 1) notFound();

  const loaded = await loadAnimeTitle(slug);
  if (!loaded) {
    const parsed = parseCatalogSlug(slug);
    if (parsed && parsed.source !== "shikimori") {
      const recovered = await recoverCanonicalSlugFromDeadProvider({
        titleHint: parsed.titleHint,
        deadSlug: slug,
      });
      if (recovered && recovered.slug !== slug) {
        permanentRedirect(`/tv/${recovered.slug}/${episode}${carryQs}`);
      }
    }
    notFound();
  }

  const { anime, episodeCount, source, releaseId, shikimoriId, release } = loaded;
  const title = animeTitle(anime);
  const poster = animePoster(anime);
  const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
  const numericShiki =
    shikimoriId && /^\d+$/.test(shikimoriId)
      ? Number(shikimoriId)
      : Number(anime.id) || 0;

  const episodesTotal = Math.max(episodeCount, episode, 1);

  const resolveQuery: WatchResolveQuery = {
    title,
    titleEn: anime.name !== title ? anime.name : release?.title_en || null,
    episode,
    shikimoriId: shikimoriId || (source === "shikimori" ? releaseId : null),
    anilibriaId: source === "anilibria" ? releaseId : null,
    kind: anime.kind,
    year: animeYear(anime),
  };

  // Empty SSR sources — client `/api/watch/resolve` fills them (same as slow SSR path).
  const sources: WatchSource[] = [];

  return (
    <div className="tv-watch">
      <div className="tv-watch-stage overflow-hidden rounded-2xl border border-[var(--card-border)] bg-black">
        <WatchPlayer
          key={canonicalSlug}
          shikimoriId={numericShiki}
          slug={canonicalSlug}
          title={title}
          poster={poster}
          episode={episode}
          episodesTotal={episodesTotal}
          sources={sources}
          bridgeOk
          resolveQuery={resolveQuery}
          pathPrefix="/tv"
          preferNativeSources
        />
      </div>
      <TvPlayerDock
        slug={canonicalSlug}
        episode={episode}
        episodesTotal={episodesTotal}
        title={title}
      />
    </div>
  );
}

import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import type { Metadata } from "next";
import { AgeConfirmGate } from "@/components/age-confirm-gate";
import { TvEpisodeGrid } from "@/components/tv/tv-episode-grid";
import {
  displayAnimeScore,
  loadAnimeTitle,
  needsHentaiAgeConfirm,
} from "@/lib/anime/load-title";
import { preferNavigableCatalogSlug } from "@/lib/anicli/client";
import { resolveSlugRedirect as resolveCatalogSlugRedirect } from "@/lib/catalog/aliases";
import { recoverCanonicalSlugFromDeadProvider } from "@/lib/catalog/recover-anilibria";
import { parseCatalogSlug } from "@/lib/anicli/client";
import {
  animePoster,
  animeSlug,
  animeTitle,
  stripShikiMarkup,
} from "@/lib/shikimori/client";
import { tvWatchHref } from "@/lib/tv/links";

import { posterSrc } from "@/lib/media";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const loaded = await loadAnimeTitle(slug);
  if (!loaded) return { title: "TV" };
  return {
    title: `TV · ${animeTitle(loaded.anime)}`,
    robots: { index: false, follow: false },
  };
}

export default async function TvTitlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const redirected = resolveCatalogSlugRedirect(slug);
  if (redirected && redirected !== slug) {
    permanentRedirect(`/tv/${redirected}`);
  }

  const loaded = await loadAnimeTitle(slug);
  if (!loaded) {
    const parsed = parseCatalogSlug(slug);
    if (parsed && parsed.source !== "shikimori") {
      const recovered = await recoverCanonicalSlugFromDeadProvider({
        titleHint: parsed.titleHint,
        deadSlug: slug,
      });
      if (recovered && recovered.slug !== slug) {
        permanentRedirect(`/tv/${recovered.slug}`);
      }
    }
    notFound();
  }

  const { anime, episodeCount } = loaded;
  const title = animeTitle(anime);
  const poster = animePoster(anime);
  const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
  const scoreLabel = displayAnimeScore(anime.score);
  const needsAgeConfirm = needsHentaiAgeConfirm(anime);
  const description =
    stripShikiMarkup(anime.description)?.slice(0, 280) || null;

  return (
    <AgeConfirmGate needsConfirm={needsAgeConfirm}>
      <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
        <div className="w-56 shrink-0 overflow-hidden rounded-2xl border border-[var(--card-border)] lg:w-64">
          {poster ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={posterSrc(poster)}
              alt={title}
              className="aspect-[2/3] w-full object-cover"
              fetchPriority="high"
            />
          ) : (
            <div className="aspect-[2/3] bg-[var(--card)]" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-4">
            <h1 className="font-logo text-4xl font-black md:text-5xl">{title}</h1>
            {scoreLabel ? (
              <span className="rounded-full border border-[#ffffff14] bg-[#ffffff08] px-4 py-1.5 text-lg font-extrabold">
                <span className="text-[var(--accent)]">★</span> {scoreLabel}
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-lg text-[var(--muted)]">
            {anime.name}
            {anime.kind ? ` · ${anime.kind}` : ""}
          </p>
          {description ? (
            <p className="mt-5 max-w-3xl text-base leading-relaxed text-[var(--muted-2)]">
              {description}
            </p>
          ) : null}

          <div className="mt-8">
            <Link
              href={tvWatchHref(canonicalSlug, 1)}
              data-tv-focus
              className="tv-cta btn btn-primary px-10 py-4 text-xl"
            >
              Смотреть
            </Link>
          </div>

          <section className="mt-10">
            <h2 className="font-logo text-2xl font-bold">Серии</h2>
            <TvEpisodeGrid
              slug={canonicalSlug}
              episodeCount={episodeCount > 0 ? episodeCount : 1}
              primaryEpisode={1}
            />
          </section>
        </div>
      </div>
    </AgeConfirmGate>
  );
}

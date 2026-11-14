import Link from "next/link";
import { notFound, permanentRedirect } from "next/navigation";
import { AddToListMenu } from "@/components/add-to-list-menu";
import { AgeConfirmGate } from "@/components/age-confirm-gate";
import { AnimeCarousel } from "@/components/anime-carousel";
import { AnimeSocial } from "@/components/anime-social";
import { loadSimilarByGenres } from "@/lib/anime/recommendations";
import { loadRelatedAnime } from "@/lib/anime/related";
import {
  displayAnimeScore,
  loadAnimeTitle,
  needsHentaiAgeConfirm,
} from "@/lib/anime/load-title";
import {
  parseCatalogSlug,
  preferNavigableCatalogSlug,
} from "@/lib/anicli/client";
import { resolveSlugRedirect as resolveCatalogSlugRedirect } from "@/lib/catalog/aliases";
import { recoverCanonicalSlugFromDeadProvider } from "@/lib/catalog/recover-anilibria";
import { getCurrentUser } from "@/lib/auth/session";
import { AnimeTrailerEmbed } from "@/components/anime-trailer-embed";
import { preferFullSizePoster, posterSrc } from "@/lib/media";
import {
  animeHeroImage,
  animePoster,
  animeSlug,
  animeTitle,
  softFetchAnimeBackdrop,
  softFetchAnimeTrailerYoutubeId,
  stripShikiMarkup,
} from "@/lib/shikimori/client";
import {
  buildTvSeriesJsonLd,
  JsonLd,
} from "@/lib/seo/json-ld";
import { buildContentMetadata } from "@/lib/seo/page-metadata";
import { absolutePublicUrl } from "@/lib/site-url";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const loaded = await loadAnimeTitle(slug);
  if (!loaded) return { title: "Аниме" };
  const title = animeTitle(loaded.anime);
  const poster = animePoster(loaded.anime);
  const description =
    (loaded.anime.description
      ? stripShikiMarkup(loaded.anime.description).slice(0, 160)
      : null) || `${title} на ChetMedia`;
  const image = poster ? absolutePublicUrl(poster) : null;
  const canonicalSlug = preferNavigableCatalogSlug(
    slug,
    animeSlug(loaded.anime),
  );
  return buildContentMetadata({
    title,
    description,
    canonicalPath: `/anime/${canonicalSlug}`,
    image,
  });
}

export default async function AnimePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const redirected = resolveCatalogSlugRedirect(slug);
  if (redirected && redirected !== slug) {
    permanentRedirect(`/anime/${redirected}`);
  }
  const loaded = await loadAnimeTitle(slug);
  if (!loaded) {
    // Dead provider id in the URL — recover a live Kodik/Shikimori slug.
    const parsed = parseCatalogSlug(slug);
    if (parsed && parsed.source !== "shikimori") {
      const recovered = await recoverCanonicalSlugFromDeadProvider({
        titleHint: parsed.titleHint,
        deadSlug: slug,
      });
      if (recovered && recovered.slug !== slug) {
        permanentRedirect(`/anime/${recovered.slug}`);
      }
    }
    notFound();
  }

  const { anime, numericId, episodeCount, source, releaseId, release, shikimoriId } = loaded;
  const user = await getCurrentUser();

  const title = animeTitle(anime);
  const poster = animePoster(anime);
  const canonicalSlug = preferNavigableCatalogSlug(slug, animeSlug(anime));
  const scoreLabel = displayAnimeScore(anime.score);

  const trailerShikiId =
    shikimoriId && /^\d+$/.test(shikimoriId)
      ? shikimoriId
      : source === "shikimori" && /^\d+$/.test(releaseId)
        ? releaseId
        : null;

  // Related, similar and optional media are independent for TTFB.
  const [relatedRaw, similarRaw, trailerYoutubeId, shikimoriBackdrop] = await Promise.all([
    loadRelatedAnime({
      source,
      releaseId,
      anime,
      release,
      shikimoriId,
      titles: [anime.name, anime.russian, release?.title_en, release?.title],
    }),
    loadSimilarByGenres({
      anime,
      exclude: [anime],
      limit: 24,
    }),
    trailerShikiId
      ? softFetchAnimeTrailerYoutubeId(trailerShikiId)
      : Promise.resolve(null),
    !anime.backdrop && trailerShikiId
      ? softFetchAnimeBackdrop(trailerShikiId)
      : Promise.resolve(null),
  ]);
  const related = relatedRaw;
  const similar = similarRaw
    .filter((item) => !related.some((r) => String(r.id) === String(item.id)))
    .slice(0, 18);
  const heroImage = preferFullSizePoster(shikimoriBackdrop || animeHeroImage(anime));
  const needsAgeConfirm = needsHentaiAgeConfirm(anime);

  const descriptionText =
    stripShikiMarkup(anime.description)?.slice(0, 300) || null;
  const imageAbs = poster ? absolutePublicUrl(poster) : null;
  const genreLabels =
    anime.genres
      ?.map((g) => g.russian || g.name)
      .filter((label): label is string => Boolean(label)) ?? [];

  return (
    <AgeConfirmGate needsConfirm={needsAgeConfirm}>
    <div>
      <JsonLd
        data={buildTvSeriesJsonLd({
          name: title,
          description: descriptionText,
          image: imageAbs,
          urlPath: `/anime/${canonicalSlug}`,
          alternativeName: anime.name !== title ? anime.name : null,
          genre: genreLabels,
          numberOfEpisodes: episodeCount > 0 ? episodeCount : null,
          aggregateRating: anime.score,
        })}
      />
      <section className="relative min-h-[48vh]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {heroImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={posterSrc(heroImage)}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-35"
              fetchPriority="high"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-[#090909]/75 to-[#090909]/40" />
        </div>
        <div className="page-wrap relative z-10 flex flex-col gap-8 py-12 md:flex-row md:items-end">
          <div className="w-40 shrink-0 overflow-hidden rounded-2xl border border-[var(--card-border)] sm:w-48">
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
          <div>
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="hero-title text-3xl font-black md:text-5xl">{title}</h1>
              {scoreLabel ? (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#ffffff14] bg-[#ffffff08] px-3 py-1 text-sm font-extrabold text-white backdrop-blur-[10px]"
                  title="Рейтинг Shikimori"
                >
                  <span className="text-[var(--accent)]">★</span>
                  {scoreLabel}
                </span>
              ) : null}
            </div>
            <p className="mt-2 text-[var(--muted)]">
              {anime.name}
              {anime.kind ? ` · ${anime.kind}` : ""}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={`/watch/${canonicalSlug}/1`} className="btn btn-primary">
                Смотреть
              </Link>
              <Link
                href={`/room/new?slug=${encodeURIComponent(canonicalSlug)}&title=${encodeURIComponent(title)}&id=${numericId}&episode=1`}
                className="btn btn-ghost"
              >
                Watch Party
              </Link>
              <AddToListMenu
                shikimoriId={
                  shikimoriId && /^\d+$/.test(shikimoriId)
                    ? Number(shikimoriId)
                    : numericId
                }
                slug={canonicalSlug}
                title={title}
                poster={poster}
                loggedIn={Boolean(user)}
                loginNext={`/anime/${canonicalSlug}`}
              />
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap grid gap-8 py-10 lg:grid-cols-[1.4fr_1fr]">
        <div className="card-panel p-5">
          <h2 className="font-logo text-xl font-bold">Описание</h2>
          <p className="mt-4 whitespace-pre-line leading-relaxed text-[var(--muted-2)]">
            {stripShikiMarkup(anime.description) || "Описание скоро появится."}
          </p>
          {anime.genres?.length ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {anime.genres.map((g) => {
                const label = g.russian || g.name;
                return (
                  <Link
                    key={g.id}
                    href={`/catalog?genre=${encodeURIComponent(label)}`}
                    className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted)] transition-colors hover:border-[var(--accent)]/45 hover:text-white"
                  >
                    {label}
                  </Link>
                );
              })}
            </div>
          ) : null}
          {trailerYoutubeId ? (
            <AnimeTrailerEmbed youtubeId={trailerYoutubeId} title={title} />
          ) : null}
        </div>
        <div className="card-panel flex max-h-[min(42rem,70vh)] min-h-0 flex-col overflow-hidden p-5">
          <h2 className="font-logo text-xl font-bold">Серии</h2>
          {episodeCount > 0 ? (
            <div className="mt-4 grid min-h-0 flex-1 auto-rows-max grid-cols-4 gap-2 overflow-y-auto overscroll-contain sm:grid-cols-5 [-webkit-overflow-scrolling:touch]">
              {Array.from({ length: episodeCount }, (_, i) => i + 1).map((ep) => (
                <Link
                  key={ep}
                  href={`/watch/${canonicalSlug}/${ep}`}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[var(--card-border)] bg-[var(--background-second)] px-2 py-2 text-center text-sm hover:border-[var(--accent)]/50"
                >
                  {ep}
                </Link>
              ))}
            </div>
          ) : (
            <p className="mt-4 text-sm text-[var(--muted)]">
              AniLibria пока не отдаёт список серий для этого релиза.
            </p>
          )}
        </div>
      </section>

      <AnimeCarousel
        title="Франшиза / сезоны"
        subtitle="Основные TV-сезоны франшизы"
        items={related}
      />

      <AnimeCarousel
        title="Похожие"
        subtitle="По общим жанрам каталога"
        items={similar}
      />

      <AnimeSocial
        shikimoriId={
          shikimoriId && /^\d+$/.test(shikimoriId) ? Number(shikimoriId) : numericId
        }
        slug={canonicalSlug}
        title={title}
        poster={poster}
        loggedIn={Boolean(user)}
        currentUsername={user?.username ?? null}
      />
    </div>
    </AgeConfirmGate>
  );
}

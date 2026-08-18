import Link from "next/link";
import { notFound } from "next/navigation";
import { AdultContentBlocked } from "@/components/adult-content-blocked";
import { HentaiCard } from "@/components/hentai-card";
import { getCurrentUser } from "@/lib/auth/session";
import {
  fetchHanimeWatch,
  formatHanimeViews,
  probeHanimeBridge,
  stripHanimeHtml,
} from "@/lib/hanime/client";
import { findPlayableAdultByTitle } from "@/lib/hanime/match-adult";
import { proxiedAdultImageUrl } from "@/lib/media";

export const metadata = {
  robots: { index: false, follow: false },
};

export default async function HentaiTitlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const user = await getCurrentUser();
  if (!user?.canViewAdult) {
    return <AdultContentBlocked />;
  }

  const { slug } = await params;
  const [video, status] = await Promise.all([
    fetchHanimeWatch(slug, { metaOnly: true }),
    probeHanimeBridge(),
  ]);
  if (!video) notFound();

  const match = await findPlayableAdultByTitle(video.name);
  const watchHref = match
    ? `/watch/${match.slug}/1`
    : `/watch/hentai/${encodeURIComponent(video.slug)}`;

  const title = video.name;
  const poster = proxiedAdultImageUrl(video.poster_url || video.cover_url);
  const heroImage = proxiedAdultImageUrl(video.cover_url || video.poster_url);
  const description = stripHanimeHtml(video.description);
  const views = formatHanimeViews(video.views);
  const franchise = (video.episodes || []).filter((e) => e.slug !== video.slug);

  return (
    <div>
      <section className="relative min-h-[48vh]">
        <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
          {heroImage ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={heroImage}
              alt=""
              className="absolute inset-0 h-full w-full object-cover opacity-35"
              referrerPolicy="no-referrer"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-[#090909]/75 to-[#090909]/40" />
        </div>
        <div className="page-wrap relative z-10 flex flex-col gap-8 py-12 md:flex-row md:items-end">
          <div className="w-40 shrink-0 overflow-hidden rounded-2xl border border-[var(--card-border)] sm:w-48">
            {poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={poster}
                alt={title}
                className="aspect-[2/3] w-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="aspect-[2/3] bg-[var(--card)]" />
            )}
          </div>
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-[var(--danger)]">
              18+
            </p>
            <h1 className="hero-title mt-2 text-3xl font-black md:text-5xl">
              {title}
            </h1>
            <p className="mt-2 text-[var(--muted)]">
              {views ? `${views} просмотров` : null}
              {video.streams.length
                ? `${views ? " · " : ""}${video.streams.length} качеств`
                : null}
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={watchHref} className="btn btn-primary">
                Смотреть
              </Link>
              {match &&
              (status.streamsOk === true ||
                status.catalogSource === "hentaimama") ? (
                <Link
                  href={`/watch/hentai/${encodeURIComponent(video.slug)}`}
                  className="btn btn-ghost"
                >
                  Другой источник
                </Link>
              ) : null}
              <Link href="/hentai" className="btn btn-ghost">
                К каталогу 18+
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="page-wrap grid gap-8 py-10 lg:grid-cols-[1.4fr_1fr]">
        <div>
          <h2 className="section-title">
            <span className="section-bar" />
            Описание
          </h2>
          <p className="mt-4 whitespace-pre-line leading-relaxed text-[var(--muted-2)]">
            {description || "Описание скоро появится."}
          </p>
          {video.tags?.length ? (
            <div className="mt-5 flex flex-wrap gap-2">
              {video.tags.map((t) => (
                <Link
                  key={t.name}
                  href={`/hentai?tag=${encodeURIComponent(t.name)}`}
                  className="rounded-full border border-[var(--card-border)] bg-[var(--card)] px-3 py-1 text-xs text-[var(--muted)] transition-colors hover:border-[var(--accent)]/45 hover:text-white"
                >
                  {t.name}
                </Link>
              ))}
            </div>
          ) : null}
        </div>
        <div className="card-panel p-5">
          <h2 className="font-logo text-xl font-bold">Качество</h2>
          {video.streams.length ? (
            <ul className="mt-4 space-y-2 text-sm text-[var(--muted-2)]">
              {video.streams.map((s, i) => (
                <li key={`${s.height}-${i}`}>
                  {s.height ? `${s.height}p` : `Поток ${i + 1}`}
                  {s.size_mbs ? ` · ~${s.size_mbs} MB` : ""}
                </li>
              ))}
            </ul>
          ) : match ? (
            <p className="mt-4 text-sm text-[var(--muted)]">
              Воспроизведение через каталог с озвучкой ({match.name}).
            </p>
          ) : (
            <p className="mt-4 text-sm text-[var(--muted)]">
              Прямой поток источника недоступен. Попробуйте другой тайтл в
              каталоге 18+.
            </p>
          )}
        </div>
      </section>

      {franchise.length ? (
        <section className="page-wrap pb-12">
          <h2 className="section-title">
            <span className="section-bar" />
            Франшиза
          </h2>
          <div className="anime-grid mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {franchise.map((ep) => (
              <div key={ep.slug} className="min-w-0 w-full">
                <HentaiCard item={ep} />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

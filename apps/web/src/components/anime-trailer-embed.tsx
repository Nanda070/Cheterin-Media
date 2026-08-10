"use client";

/** Lightweight YouTube trailer embed for anime title pages. */
export function AnimeTrailerEmbed({
  youtubeId,
  title,
}: {
  youtubeId: string;
  title: string;
}) {
  const id = youtubeId.trim();
  if (!id || !/^[\w-]{6,}$/.test(id)) return null;

  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1`;

  return (
    <section className="page-wrap py-6 md:py-8">
      <h2 className="section-title">
        <span className="section-bar" />
        Трейлер
      </h2>
      <p className="section-sub">Официальный ролик с Shikimori</p>
      <div className="mt-4 overflow-hidden rounded-2xl border border-[var(--card-border)] bg-black">
        <div className="relative aspect-video w-full">
          <iframe
            className="absolute inset-0 h-full w-full"
            src={src}
            title={`Трейлер: ${title}`}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
            allowFullScreen
            loading="lazy"
            referrerPolicy="strict-origin-when-cross-origin"
          />
        </div>
      </div>
    </section>
  );
}

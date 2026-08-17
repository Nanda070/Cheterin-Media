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
    <section className="mt-7 w-full max-w-72" aria-labelledby="anime-trailer-title">
      <h2 className="section-title">
        <span className="section-bar" />
        <span id="anime-trailer-title">Трейлер</span>
      </h2>
      <div className="mt-3 flex aspect-square items-center overflow-hidden rounded-2xl border border-[var(--card-border)] bg-black shadow-lg shadow-black/20">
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

import { AnimeCard } from "@/components/anime-card";
import type { ShikimoriAnime } from "@/lib/shikimori/types";

export function AnimeCarousel({
  title,
  subtitle,
  items,
}: {
  title: string;
  subtitle?: string;
  items: ShikimoriAnime[];
}) {
  if (!items.length) return null;

  return (
    <section className="page-wrap mt-10 md:mt-12">
      <h2 className="section-title">
        <span className="section-bar" />
        {title}
      </h2>
      {subtitle ? <p className="section-sub">{subtitle}</p> : <div className="mb-5" />}
      <div className="carousel-container">
        <div className="anime-carousel">
          {items.map((anime) => (
            <AnimeCard key={anime.id} anime={anime} />
          ))}
        </div>
      </div>
    </section>
  );
}

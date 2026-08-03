import { AnimeCard } from "@/components/anime-card";
import type { ShikimoriAnime } from "@/lib/shikimori/client";

export function AnimeGrid({
  items,
  empty = "Ничего не найдено",
  showRanks = false,
}: {
  items: ShikimoriAnime[];
  empty?: string;
  showRanks?: boolean;
}) {
  if (!items.length) {
    return <p className="text-[var(--muted)]">{empty}</p>;
  }

  return (
    <div className="anime-grid grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7">
      {items.map((anime, index) => (
        <div key={anime.id} className="min-w-0 w-full">
          <AnimeCard anime={anime} rank={showRanks ? index + 1 : undefined} />
        </div>
      ))}
    </div>
  );
}

import Link from "next/link";
import type { HanimeCard } from "@/lib/hanime/client";
import { formatHanimeViews } from "@/lib/hanime/client";

export function HentaiCard({ item }: { item: HanimeCard }) {
  const views = formatHanimeViews(item.views);
  const href = `/hentai/${encodeURIComponent(item.slug)}`;

  return (
    <Link href={href} className="anime-card group">
      <div className="anime-card-poster-wrapper">
        {item.cover_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={item.cover_url}
            alt={item.name}
            className="anime-card-poster"
            loading="lazy"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--card)] p-3 text-center text-xs text-[var(--muted)]">
            {item.name}
          </div>
        )}
        <div className="pointer-events-none absolute left-2 top-2 z-[2] rounded bg-[var(--danger)]/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
          18+
        </div>
        {views ? (
          <div className="anime-card-score" aria-label={`${views} просмотров`}>
            {views}
          </div>
        ) : null}
        <div className="anime-card-overlay">
          <div className="anime-card-info">
            <span className="anime-card-info-item line-clamp-2">{item.name}</span>
          </div>
        </div>
      </div>
      <p className="anime-card-title mt-2 line-clamp-2 text-sm font-semibold leading-snug">
        {item.name}
      </p>
    </Link>
  );
}

export function HentaiGrid({
  items,
  empty = "Ничего не найдено",
}: {
  items: HanimeCard[];
  empty?: string;
}) {
  if (!items.length) {
    return <p className="text-[var(--muted)]">{empty}</p>;
  }

  return (
    <div className="anime-grid grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7">
      {items.map((item) => (
        <div key={`${item.id}-${item.slug}`} className="min-w-0 w-full">
          <HentaiCard item={item} />
        </div>
      ))}
    </div>
  );
}

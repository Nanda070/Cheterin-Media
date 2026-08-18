import Link from "next/link";
import type { HanimeCard } from "@/lib/hanime/client";
import { formatHanimeViews } from "@/lib/hanime/client";
import { proxiedAdultImageUrl } from "@/lib/media";

/** Unified 18+ catalog card (AniLibria or hanime). */
export type HentaiFeedItem = {
  key: string;
  name: string;
  href: string;
  cover_url?: string | null;
  /** Corner badge, e.g. views or score. */
  meta?: string | null;
  /** Source chip on the poster (AL / H). */
  source?: "anilibria" | "hanime";
};

export function HentaiFeedCard({ item }: { item: HentaiFeedItem }) {
  const coverSrc = proxiedAdultImageUrl(item.cover_url);
  return (
    <Link href={item.href} className="anime-card group">
      <div className="anime-card-poster-wrapper">
        {coverSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverSrc}
            alt={item.name}
            className="anime-card-poster"
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="flex h-full items-center justify-center bg-[var(--card)] p-3 text-center text-xs text-[var(--muted)]">
            {item.name}
          </div>
        )}
        <div className="pointer-events-none absolute left-2 top-2 z-[2] rounded bg-[var(--danger)]/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white">
          18+
        </div>
        {item.source ? (
          <div className="pointer-events-none absolute right-2 top-2 z-[2] rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-white/90">
            {item.source === "anilibria" ? "AL" : "H"}
          </div>
        ) : null}
        {item.meta ? (
          <div className="anime-card-score" aria-label={item.meta}>
            {item.meta}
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

export function HentaiCard({ item }: { item: HanimeCard }) {
  const views = formatHanimeViews(item.views);
  return (
    <HentaiFeedCard
      item={{
        key: `${item.id}-${item.slug}`,
        name: item.name,
        href: `/hentai/${encodeURIComponent(item.slug)}`,
        cover_url: item.cover_url,
        meta: views,
        source: "hanime",
      }}
    />
  );
}

export function HentaiGrid({
  items,
  empty = "Ничего не найдено",
}: {
  items: HentaiFeedItem[];
  empty?: string;
}) {
  if (!items.length) {
    return <p className="text-[var(--muted)]">{empty}</p>;
  }

  return (
    <div className="anime-grid grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7">
      {items.map((item) => (
        <div key={item.key} className="min-w-0 w-full">
          <HentaiFeedCard item={item} />
        </div>
      ))}
    </div>
  );
}

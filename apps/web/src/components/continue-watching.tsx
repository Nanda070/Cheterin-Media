"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CarouselRail } from "@/components/carousel-rail";
import { getGuestProgress, type GuestProgress } from "@/lib/guest/storage";

const MAX_ITEMS = 5;

type ContinueItem = {
  shikimoriId: number;
  slug: string;
  title: string;
  episode: number;
  poster?: string | null;
  updatedAt: number;
};

function guestToItem(g: GuestProgress): ContinueItem {
  return {
    shikimoriId: g.shikimoriId,
    slug: g.slug,
    title: g.title,
    episode: g.episode,
    poster: g.poster,
    updatedAt: g.updatedAt || 0,
  };
}

/** Last 3–5 watched titles — open watch page at the saved episode. */
export function ContinueWatching() {
  const [items, setItems] = useState<ContinueItem[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const guest = getGuestProgress().map(guestToItem);
      let account: ContinueItem[] = [];

      try {
        const res = await fetch("/api/progress");
        if (res.ok) {
          const data = (await res.json()) as {
            items?: Array<{
              shikimoriId: number;
              slug: string;
              title: string;
              episode: number;
              poster?: string | null;
              updatedAt?: string | number | Date;
            }>;
          };
          account = (data.items || []).map((row) => ({
            shikimoriId: row.shikimoriId,
            slug: row.slug,
            title: row.title,
            episode: row.episode,
            poster: row.poster,
            updatedAt: row.updatedAt
              ? new Date(row.updatedAt).getTime() || 0
              : 0,
          }));
        }
      } catch {
        /* guest-only */
      }

      const byId = new Map<number, ContinueItem>();
      for (const row of [...guest, ...account]) {
        const prev = byId.get(row.shikimoriId);
        if (!prev || row.updatedAt >= prev.updatedAt) byId.set(row.shikimoriId, row);
      }

      const ranked = [...byId.values()]
        .sort((a, b) => b.updatedAt - a.updatedAt)
        .slice(0, MAX_ITEMS);

      if (!cancelled) setItems(ranked);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items.length) return null;

  return (
    <section className="page-wrap mt-10 md:mt-12">
      <h2 className="section-title">
        <span className="section-bar" />
        Продолжить просмотр
      </h2>
      <p className="section-sub">Последние тайтлы · сразу на серию</p>

      <CarouselRail ariaLabel="Продолжить просмотр">
        {items.map((item) => (
          <Link
            key={item.shikimoriId}
            href={`/watch/${item.slug}/${item.episode}`}
            className="anime-card"
          >
            <div className="anime-card-poster-wrapper">
              {item.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.poster}
                  alt=""
                  className="anime-card-poster"
                  loading="lazy"
                />
              ) : null}
              <div className="anime-card-score">эп {item.episode}</div>
            </div>
            <p className="anime-card-title">{item.title}</p>
          </Link>
        ))}
      </CarouselRail>
    </section>
  );
}

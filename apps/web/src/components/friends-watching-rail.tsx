"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CarouselRail } from "@/components/carousel-rail";

import { posterSrc } from "@/lib/media";
type FeedItem = {
  userId: string;
  username: string;
  slug: string;
  title: string;
  poster: string | null;
  episode: number;
};

export function FriendsWatchingRail() {
  const [items, setItems] = useState<FeedItem[]>([]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/friends/feed")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data: { items?: FeedItem[] } | null) => {
        if (cancelled || !data?.items?.length) return;
        setItems(data.items.slice(0, 16));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  if (!items.length) return null;

  return (
    <section className="page-wrap mt-10 md:mt-12">
      <div className="mb-2 flex items-end justify-between gap-3">
        <div>
          <h2 className="section-title">
            <span className="section-bar" />
            Друзья смотрят
          </h2>
          <p className="section-sub">Активность друзей и подписок</p>
        </div>
        <Link href="/friends" className="text-sm font-semibold text-[var(--accent)] hover:underline">
          Друзья
        </Link>
      </div>
      <CarouselRail ariaLabel="Друзья смотрят">
        {items.map((item, i) => (
          <Link
            key={`${item.userId}-${item.slug}-${item.episode}-${i}`}
            href={`/watch/${item.slug}/${item.episode}`}
            className="anime-card"
          >
            <div className="anime-card-poster-wrapper">
              {item.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={posterSrc(item.poster)}
                  alt=""
                  className="anime-card-poster"
                  loading="lazy"
                />
              ) : null}
              <div className="anime-card-score">эп {item.episode}</div>
            </div>
            <p className="anime-card-title">{item.title}</p>
            <p className="mt-0.5 truncate text-xs text-[var(--muted)]">@{item.username}</p>
          </Link>
        ))}
      </CarouselRail>
    </section>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { getGuestProgress, type GuestProgress } from "@/lib/guest/storage";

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

function pickLatest(items: ContinueItem[]): ContinueItem | null {
  if (!items.length) return null;
  return items.reduce((best, cur) =>
    (cur.updatedAt || 0) >= (best.updatedAt || 0) ? cur : best,
  );
}

/** Last watched title on the home page — opens the anime page. */
export function ContinueWatching() {
  const [item, setItem] = useState<ContinueItem | null>(null);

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

      // Prefer newer of account vs guest per anime, then take the newest overall.
      const byId = new Map<number, ContinueItem>();
      for (const row of [...guest, ...account]) {
        const prev = byId.get(row.shikimoriId);
        if (!prev || row.updatedAt >= prev.updatedAt) byId.set(row.shikimoriId, row);
      }

      if (!cancelled) setItem(pickLatest([...byId.values()]));
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!item) return null;

  return (
    <section className="page-wrap mt-10 md:mt-12">
      <h2 className="section-title">
        <span className="section-bar" />
        Продолжить просмотр
      </h2>
      <p className="section-sub">Последнее, что вы смотрели</p>

      <Link href={`/anime/${item.slug}`} className="anime-card mt-3 max-w-[11rem]">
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
    </section>
  );
}

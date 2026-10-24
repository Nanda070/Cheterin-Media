"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CarouselRail } from "@/components/carousel-rail";
import {
  getGuestProgress,
  removeGuestProgress,
  type GuestProgress,
} from "@/lib/guest/storage";

import { posterSrc } from "@/lib/media";
const MAX_ITEMS = 5;

type ContinueItem = {
  shikimoriId: number;
  slug: string;
  title: string;
  episode: number;
  poster?: string | null;
  updatedAt: number;
  listStatus?: string | null;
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

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/** Boost abandoned / stopped titles touched in the last 7 days. */
function smartScore(item: ContinueItem, now: number): number {
  const age = now - item.updatedAt;
  const recent = age >= 0 && age < WEEK_MS;
  const abandoned =
    item.listStatus === "dropped" ||
    item.listStatus === "on_hold" ||
    item.listStatus === "paused";
  let score = item.updatedAt;
  if (recent && abandoned) score += WEEK_MS * 2;
  else if (recent) score += WEEK_MS * 0.35;
  return score;
}

/** Last 3–5 watched titles — open watch page at the saved episode. */
export function ContinueWatching() {
  const [items, setItems] = useState<ContinueItem[]>([]);
  const [busyId, setBusyId] = useState<number | null>(null);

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
              listStatus?: string | null;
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
            listStatus: row.listStatus ?? null,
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

      const now = Date.now();
      const ranked = [...byId.values()]
        .sort((a, b) => smartScore(b, now) - smartScore(a, now))
        .slice(0, MAX_ITEMS);

      if (!cancelled) setItems(ranked);
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, []);

  async function dismiss(shikimoriId: number) {
    if (busyId != null) return;
    setBusyId(shikimoriId);
    removeGuestProgress(shikimoriId);
    setItems((prev) => prev.filter((x) => x.shikimoriId !== shikimoriId));
    try {
      await fetch(`/api/progress?shikimoriId=${shikimoriId}`, {
        method: "DELETE",
      });
    } catch {
      /* local already cleared */
    } finally {
      setBusyId(null);
    }
  }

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
          <div key={item.shikimoriId} className="anime-card cw-card">
            <button
              type="button"
              className="cw-dismiss"
              aria-label={`Убрать «${item.title}» из продолжить просмотр`}
              disabled={busyId === item.shikimoriId}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                void dismiss(item.shikimoriId);
              }}
            >
              ×
            </button>
            <Link href={`/watch/${item.slug}/${item.episode}`} className="cw-card-link">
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
            </Link>
          </div>
        ))}
      </CarouselRail>
    </section>
  );
}

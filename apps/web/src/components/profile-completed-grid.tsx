"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { posterSrc } from "@/lib/media";
export type ProfileListCard = {
  id: string;
  slug: string;
  title: string;
  poster: string | null;
};

const PAGE = 24;

export function ProfileCompletedGrid({
  items,
  username,
  skin = "poster",
}: {
  items: ProfileListCard[];
  username: string;
  skin?: "poster" | "compact";
}) {
  const [visible, setVisible] = useState(PAGE);
  const shown = useMemo(() => items.slice(0, visible), [items, visible]);
  const more = items.length > visible;
  const compact = skin === "compact";

  if (!items.length) return null;

  return (
    <section className="mt-12 space-y-4">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="section-title">
            <span className="section-bar" />
            Просмотрено
          </h2>
          <p className="section-sub">
            {items.length} в списке
            {items.length > PAGE ? " · листай ниже" : ""}
            {compact ? " · компактная сетка" : ""}
          </p>
        </div>
        <Link
          href={`/u/${encodeURIComponent(username)}/list?status=completed`}
          className="text-sm text-[var(--accent)] hover:underline"
        >
          Весь список
        </Link>
      </div>
      <div
        className={
          compact
            ? "grid grid-cols-4 gap-2 sm:grid-cols-6 md:grid-cols-8 lg:grid-cols-10"
            : "grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-6"
        }
      >
        {shown.map((item) => (
          <Link
            key={item.id}
            href={`/anime/${item.slug}`}
            className={`group block overflow-hidden rounded-xl bg-[var(--background-second)] transition hover:ring-1 hover:ring-[var(--accent)]/40 ${
              compact ? "!rounded-lg" : ""
            }`}
          >
            <div className={compact ? "aspect-square overflow-hidden" : "aspect-[2/3] overflow-hidden"}>
              {item.poster ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={posterSrc(item.poster)}
                  alt=""
                  className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[var(--muted)]">
                  нет постера
                </div>
              )}
            </div>
            {!compact ? (
              <p className="line-clamp-2 px-2 py-2 text-xs font-medium">{item.title}</p>
            ) : (
              <p className="line-clamp-1 px-1 py-1 text-[10px] font-medium">{item.title}</p>
            )}
          </Link>
        ))}
      </div>
      {more ? (
        <div className="flex justify-center">
          <button
            type="button"
            className="btn btn-ghost text-sm font-bold"
            onClick={() => setVisible((n) => n + PAGE)}
          >
            Показать ещё ({items.length - visible})
          </button>
        </div>
      ) : null}
    </section>
  );
}

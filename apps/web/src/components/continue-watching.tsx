"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CarouselRail } from "@/components/carousel-rail";
import { getGuestProgress, type GuestProgress } from "@/lib/guest/storage";

export function ContinueWatching() {
  const [items, setItems] = useState<GuestProgress[]>([]);

  useEffect(() => {
    setItems(getGuestProgress().slice(0, 12));
  }, []);

  if (!items.length) return null;

  return (
    <section className="page-wrap mt-10 md:mt-12">
      <h2 className="section-title">
        <span className="section-bar" />
        Продолжить просмотр
      </h2>
      <p className="section-sub">Сохранено локально в режиме гостя</p>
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

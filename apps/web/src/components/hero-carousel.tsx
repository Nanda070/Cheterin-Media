"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { preferFullSizePoster, posterSrc } from "@/lib/media";
import {
  animeHeroImage,
  animeSlug,
  animeTitle,
  type ShikimoriAnime,
} from "@/lib/shikimori/types";

export function HeroCarousel({ items }: { items: ShikimoriAnime[] }) {
  const slides = items.slice(0, 8);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (slides.length < 2) return;
    const id = window.setInterval(() => {
      setIndex((prev) => (prev + 1) % slides.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [slides.length]);

  if (!slides.length) {
    return (
      <section className="relative flex h-[52vh] min-h-[420px] w-full items-end bg-[#050505] md:h-[64vh] md:min-h-[560px]">
        <div className="page-wrap pb-16">
          <p className="font-logo text-4xl font-black">
            Chet<span className="text-[var(--accent)]">Media</span>
          </p>
          <p className="mt-3 text-[var(--muted)]">Загрузка каталога…</p>
        </div>
      </section>
    );
  }

  const current = slides[index];
  const title = animeTitle(current);
  const image = preferFullSizePoster(animeHeroImage(current));
  const usingPosterFallback = Boolean(image && !current.backdrop);
  const slug = animeSlug(current);

  return (
    <section className="relative h-[52vh] min-h-[420px] w-full overflow-hidden md:h-[64vh] md:min-h-[600px]">
      <div className="absolute inset-0 bg-[#050505]" />
      {image ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={current.id}
          src={posterSrc(image)}
          alt=""
          fetchPriority="high"
          className={
            usingPosterFallback
              ? "absolute inset-0 h-full w-full scale-110 object-cover object-[center_20%] opacity-50 blur-[2px] transition-opacity duration-500"
              : "absolute inset-0 h-full w-full object-cover object-[center_30%] opacity-55 transition-opacity duration-500"
          }
        />
      ) : null}
      <div className="absolute inset-0 bg-black/25" />
      <div className="absolute inset-0 bg-gradient-to-t from-[#090909] via-[#090909]/55 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#090909] via-[#090909]/55 to-transparent" />

      <div className="absolute inset-x-0 bottom-0 z-10">
        <div className="page-wrap flex flex-col gap-6 pb-6 pt-6 md:gap-8 md:pb-8 md:pt-10 lg:pb-10 lg:pt-14">
          <div className="max-w-2xl">
            <h1 className="hero-title mb-3 line-clamp-2 text-xl font-black leading-tight text-white md:text-3xl lg:text-4xl">
              {title}
            </h1>
            <p className="mb-5 line-clamp-4 max-w-2xl text-sm leading-relaxed text-white/80 md:text-base">
              {current.description?.replace(/<[^>]+>/g, "") ||
                `${current.name}${current.score ? ` · ★ ${current.score}` : ""}`}
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href={`/watch/${slug}/1`} className="btn btn-primary">
                Смотреть
              </Link>
              <Link href={`/anime/${slug}`} className="btn btn-ghost">
                Подробнее
              </Link>
            </div>
          </div>

          <div className="flex gap-2">
            {slides.map((slide, i) => (
              <button
                key={slide.id}
                type="button"
                aria-label={`Слайд ${i + 1}`}
                onClick={() => setIndex(i)}
                className={`h-1.5 rounded-full transition-all duration-300 ${
                  i === index ? "w-8 bg-[var(--accent)]" : "w-1.5 bg-white/35 hover:bg-white/60"
                }`}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

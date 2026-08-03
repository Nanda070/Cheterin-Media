"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import {
  buildCatalogHref,
  CATALOG_SORT_OPTIONS,
  type CatalogGenreMeta,
} from "@/lib/catalog-url";

const CHIP_LIMIT = 18;
/** Top genres by catalog count — shown as «Избранные жанры» above the full chip row. */
const PINNED_LIMIT = 6;

/** Display label: «мультфильм» → «Мультфильм». URL values stay raw. */
function formatGenreLabel(name: string): string {
  return name
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/(^|[\s\-‑/])(\S)/gu, (_, sep: string, ch: string) =>
      sep + ch.toLocaleUpperCase("ru-RU"),
    );
}

function toggleGenre(selected: string[], name: string) {
  const key = name.toLowerCase();
  const has = selected.some((g) => g.toLowerCase() === key);
  if (has) return selected.filter((g) => g.toLowerCase() !== key);
  return [...selected, name];
}

export function CatalogFilters({
  q,
  selectedGenres,
  sort,
  order,
  genres,
}: {
  q?: string;
  selectedGenres: string[];
  sort?: string;
  order?: string;
  genres: CatalogGenreMeta[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const list = genres ?? [];
  // meta.genres is already sorted by count desc from the bridge.
  const pinned = list.slice(0, PINNED_LIMIT);
  const pinnedKeys = new Set(pinned.map((g) => g.name.toLowerCase()));
  const visible = list
    .filter((g) => !pinnedKeys.has(g.name.toLowerCase()))
    .slice(0, CHIP_LIMIT);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [canLeft, setCanLeft] = useState(false);
  const [canRight, setCanRight] = useState(false);

  const updateScrollHints = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    setCanLeft(el.scrollLeft > 2);
    setCanRight(max > 2 && el.scrollLeft < max - 2);
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    updateScrollHints();
    const onScroll = () => updateScrollHints();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(updateScrollHints);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
    };
  }, [updateScrollHints, visible.length]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.55), behavior: "smooth" });
  };

  const genreHref = (name: string) => {
    const next = toggleGenre(selectedGenres, name);
    return buildCatalogHref({
      q,
      genre: next,
      sort,
      order,
      page: 1,
    });
  };

  return (
    <div className={`mt-5 space-y-3 ${pending ? "opacity-70" : ""}`}>
      <form className="max-w-xl" action="/catalog" method="get">
        {selectedGenres.length ? (
          <input type="hidden" name="genre" value={selectedGenres.join(",")} />
        ) : null}
        {sort ? <input type="hidden" name="sort" value={sort} /> : null}
        {order && sort ? <input type="hidden" name="order" value={order} /> : null}
        <label className="search-pill">
          <input
            name="q"
            defaultValue={q || ""}
            placeholder="Поиск аниме или жанра…"
          />
        </label>
      </form>

      {pinned.length ? (
        <div className="catalog-pinned">
          <p className="catalog-pinned-label">Избранные жанры</p>
          <div className="catalog-pinned-row">
            {pinned.map((g) => {
              const active = selectedGenres.some(
                (s) => s.toLowerCase() === g.name.toLowerCase(),
              );
              return (
                <Link
                  key={`pinned-${g.name}`}
                  href={genreHref(g.name)}
                  className={`catalog-chip catalog-chip--pinned ${active ? "is-active" : ""}`}
                  title={`${g.count}`}
                >
                  {formatGenreLabel(g.name)}
                </Link>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="catalog-filters-bar">
        <div
          className={`catalog-genre-wrap ${canLeft ? "has-left" : ""} ${canRight ? "has-right" : ""}`}
        >
          {canLeft ? (
            <button
              type="button"
              className="catalog-genre-nav catalog-genre-nav--left"
              aria-label="Прокрутить жанры влево"
              onClick={() => scrollByDir(-1)}
            >
              ‹
            </button>
          ) : null}
          <div ref={scrollerRef} className="catalog-genre-row">
            <Link
              href={buildCatalogHref({ q, sort, order, page: 1 })}
              className={`catalog-chip ${selectedGenres.length === 0 ? "is-active" : ""}`}
            >
              Все
            </Link>
            {visible.map((g) => {
              const active = selectedGenres.some(
                (s) => s.toLowerCase() === g.name.toLowerCase(),
              );
              return (
                <Link
                  key={g.name}
                  href={genreHref(g.name)}
                  className={`catalog-chip ${active ? "is-active" : ""}`}
                  title={`${g.count}`}
                >
                  {formatGenreLabel(g.name)}
                </Link>
              );
            })}
          </div>
          {canRight ? (
            <button
              type="button"
              className="catalog-genre-nav catalog-genre-nav--right"
              aria-label="Прокрутить жанры вправо"
              onClick={() => scrollByDir(1)}
            >
              ›
            </button>
          ) : null}
        </div>

        <label className="catalog-sort">
          <span className="sr-only">Сортировка</span>
          <select
            className="catalog-sort-select"
            value={sort || ""}
            onChange={(e) => {
              const value = e.target.value;
              startTransition(() => {
                router.push(
                  buildCatalogHref({
                    q,
                    genre: selectedGenres,
                    sort: value || undefined,
                    order: value === "title" ? "asc" : value ? "desc" : undefined,
                    page: 1,
                  }),
                );
              });
            }}
          >
            {CATALOG_SORT_OPTIONS.map((opt) => (
              <option key={opt.value || "default"} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

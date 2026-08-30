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
  CatalogGenrePicker,
  formatGenreLabel,
} from "@/components/catalog-genre-picker";
import {
  buildCatalogHref,
  CATALOG_SORT_OPTIONS,
  type CatalogGenreMeta,
} from "@/lib/catalog-url";

const CHIP_LIMIT = 18;
/** Top genres by catalog count — shown as «Избранные жанры» above the full chip row. */
const PINNED_LIMIT = 5;
/** Hidden from genre selection UI only — titles with this tag stay in the catalog. */
const HIDDEN_SELECTION_GENRES = new Set(["мультфильм"]);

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
  status,
  season,
  hasPlayer,
}: {
  q?: string;
  selectedGenres: string[];
  sort?: string;
  order?: string;
  genres: CatalogGenreMeta[];
  status?: string;
  season?: string;
  hasPlayer?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const list = (genres ?? []).filter(
    (g) => !HIDDEN_SELECTION_GENRES.has(g.name.toLowerCase()),
  );
  const selected = selectedGenres.filter(
    (g) => !HIDDEN_SELECTION_GENRES.has(g.toLowerCase()),
  );
  // meta.genres is already sorted by count desc from the bridge.
  const pinned = list.slice(0, PINNED_LIMIT);
  const pinnedKeys = new Set(pinned.map((g) => g.name.toLowerCase()));
  const selectedKeys = new Set(selected.map((g) => g.toLowerCase()));
  const chipPool = list.filter((g) => !pinnedKeys.has(g.name.toLowerCase()));
  // Keep active genres visible even when they fall outside the popular chip window.
  const selectedOutside = chipPool.filter((g) =>
    selectedKeys.has(g.name.toLowerCase()),
  );
  const popular = chipPool
    .filter((g) => !selectedKeys.has(g.name.toLowerCase()))
    .slice(0, Math.max(0, CHIP_LIMIT - selectedOutside.length));
  const visible = [...selectedOutside, ...popular];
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

  const baseParams = {
    q,
    genre: selected,
    sort,
    order,
    status,
    season,
    hasPlayer,
  };

  const genreHref = (name: string) => {
    const next = toggleGenre(selected, name);
    return buildCatalogHref({
      ...baseParams,
      genre: next,
      page: 1,
    });
  };

  return (
    <div className={`mt-5 space-y-3 ${pending ? "opacity-70" : ""}`}>
      <form className="max-w-xl" action="/catalog" method="get">
        {selected.length ? (
          <input type="hidden" name="genre" value={selected.join(",")} />
        ) : null}
        {sort ? <input type="hidden" name="sort" value={sort} /> : null}
        {order && sort ? <input type="hidden" name="order" value={order} /> : null}
        {status ? <input type="hidden" name="status" value={status} /> : null}
        {season ? <input type="hidden" name="season" value={season} /> : null}
        {hasPlayer ? <input type="hidden" name="hasPlayer" value="1" /> : null}
        <label className="search-pill">
          <input
            name="q"
            defaultValue={q || ""}
            placeholder="Поиск аниме или жанра…"
          />
        </label>
      </form>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-sm">
          <span className="catalog-copy-indent mb-1 block text-xs text-[var(--muted)]">
            Статус
          </span>
          <select
            className="catalog-sort-select"
            value={status || ""}
            onChange={(e) => {
              startTransition(() => {
                router.push(
                  buildCatalogHref({
                    ...baseParams,
                    status: e.target.value || undefined,
                    page: 1,
                  }),
                );
              });
            }}
          >
            <option value="">Любой</option>
            <option value="ongoing">Онгоинг</option>
            <option value="released">Вышло</option>
          </select>
        </label>
        <label className="block text-sm">
          <span className="catalog-copy-indent mb-1 block text-xs text-[var(--muted)]">
            Год / сезон
          </span>
          <input
            className="input !py-2 !text-sm"
            defaultValue={season || ""}
            placeholder="2024 spring"
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault();
              const value = (e.target as HTMLInputElement).value.trim();
              startTransition(() => {
                router.push(
                  buildCatalogHref({
                    ...baseParams,
                    season: value || undefined,
                    page: 1,
                  }),
                );
              });
            }}
          />
        </label>
        <label className="flex items-center gap-2 pb-2 text-sm text-[var(--muted)]">
          <input
            type="checkbox"
            checked={Boolean(hasPlayer)}
            onChange={(e) => {
              startTransition(() => {
                router.push(
                  buildCatalogHref({
                    ...baseParams,
                    hasPlayer: e.target.checked || undefined,
                    page: 1,
                  }),
                );
              });
            }}
          />
          Есть плеер
        </label>
      </div>

      <div className="catalog-pinned">
        <p className="catalog-pinned-label">Избранные жанры</p>
        <div className="catalog-pinned-row">
          {pinned.map((g) => {
            const active = selected.some(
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
          <Link href="/top" className="catalog-chip catalog-chip--top">
            Топ 100
          </Link>
        </div>
      </div>

      <div className="catalog-filters-bar">
        <div className="catalog-genre-wrap">
          <div className="catalog-genre-lead">
            <Link
              href={buildCatalogHref({ ...baseParams, genre: [], page: 1 })}
              className={`catalog-chip ${selected.length === 0 ? "is-active" : ""}`}
            >
              Все
            </Link>
            <CatalogGenrePicker
              genres={list}
              selectedGenres={selected}
              genreHref={genreHref}
            />
          </div>
          <div
            className={`catalog-genre-scroll ${canLeft ? "has-left" : ""} ${canRight ? "has-right" : ""}`}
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
              {visible.map((g) => {
                const active = selectedKeys.has(g.name.toLowerCase());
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
                    ...baseParams,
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

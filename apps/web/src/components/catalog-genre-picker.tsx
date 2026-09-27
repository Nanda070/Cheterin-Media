"use client";

import Link from "next/link";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { createPortal } from "react-dom";
import type { CatalogGenreMeta } from "@/lib/catalog-url";
import {
  clientTrueSnapshot,
  serverFalseSnapshot,
  subscribeNever,
} from "@/lib/react/client-store";

/** Display label: «мультфильм» → «Мультфильм». URL values stay raw. */
export function formatGenreLabel(name: string): string {
  return name
    .trim()
    .toLocaleLowerCase("ru-RU")
    .replace(/(^|[\s\-‑/])(\S)/gu, (_, sep: string, ch: string) =>
      sep + ch.toLocaleUpperCase("ru-RU"),
    );
}

type MenuPos = {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  mode: "popover" | "sheet";
};

export function CatalogGenrePicker({
  genres,
  selectedGenres,
  genreHref,
}: {
  genres: CatalogGenreMeta[];
  selectedGenres: string[];
  genreHref: (name: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [pos, setPos] = useState<MenuPos | null>(null);
  const mounted = useSyncExternalStore(
    subscribeNever,
    clientTrueSnapshot,
    serverFalseSnapshot,
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const selectedCount = selectedGenres.length;
  const activeQuery = open ? query : "";

  useEffect(() => {
    if (!open) return;

    const place = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;
      const r = trigger.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isSheet = vw < 640;

      if (isSheet) {
        setPos({
          top: 0,
          left: 0,
          width: vw,
          maxHeight: Math.min(vh * 0.78, 560),
          mode: "sheet",
        });
        return;
      }

      const width = Math.min(Math.max(280, r.width * 3.2), Math.min(360, vw - 16));
      const maxHeight = Math.min(vh * 0.55, 420);
      let left = r.left;
      if (left + width > vw - 8) left = vw - width - 8;
      if (left < 8) left = 8;
      const spaceBelow = vh - r.bottom - 10;
      const preferBelow = spaceBelow >= Math.min(maxHeight, 200);
      const top = preferBelow
        ? r.bottom + 8
        : Math.max(8, r.top - maxHeight - 8);
      setPos({ top, left, width, maxHeight, mode: "popover" });
    };

    place();

    const onPointer = (e: PointerEvent) => {
      const t = e.target as Node;
      if (rootRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
      setQuery("");
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        setOpen(false);
        setQuery("");
        triggerRef.current?.focus();
      }
    };

    const listenTimer = window.setTimeout(() => {
      window.addEventListener("pointerdown", onPointer);
    }, 0);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);

    const focusTimer = window.setTimeout(() => {
      searchRef.current?.focus();
    }, 30);

    const prevOverflow = document.body.style.overflow;
    if (window.innerWidth < 640) {
      document.body.style.overflow = "hidden";
    }

    return () => {
      window.clearTimeout(listenTimer);
      window.clearTimeout(focusTimer);
      window.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!genres.length) return null;

  const needle = activeQuery.trim().toLocaleLowerCase("ru-RU");
  const filtered = needle
    ? genres.filter((g) => {
        const label = formatGenreLabel(g.name).toLocaleLowerCase("ru-RU");
        return (
          label.includes(needle) ||
          g.name.toLocaleLowerCase("ru-RU").includes(needle)
        );
      })
    : genres;

  const menu = open && pos && mounted
    ? createPortal(
        <>
          {pos.mode === "sheet" ? (
            <div
              className="catalog-genre-picker-backdrop"
              aria-hidden
              onMouseDown={() => setOpen(false)}
            />
          ) : null}
          <div
            ref={menuRef}
            className={`catalog-genre-picker-menu catalog-genre-picker-menu--${pos.mode}`}
            role="dialog"
            aria-label="Все жанры"
            style={
              pos.mode === "popover"
                ? {
                    top: pos.top,
                    left: pos.left,
                    width: pos.width,
                    maxHeight: pos.maxHeight,
                  }
                : { maxHeight: pos.maxHeight }
            }
          >
            <div className="catalog-genre-picker-head">
              {pos.mode === "sheet" ? (
                <div className="catalog-genre-picker-sheet-bar">
                  <p className="catalog-genre-picker-title">Все жанры</p>
                  <button
                    type="button"
                    className="catalog-genre-picker-close"
                    aria-label="Закрыть"
                    onClick={() => setOpen(false)}
                  >
                    ✕
                  </button>
                </div>
              ) : (
                <p className="catalog-genre-picker-title">Все жанры</p>
              )}
              <label className="catalog-genre-picker-search">
                <span className="sr-only">Поиск жанра</span>
                <input
                  ref={searchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Найти жанр…"
                  autoComplete="off"
                  enterKeyHint="search"
                />
              </label>
            </div>
            <div className="catalog-genre-picker-scroll" id={listId}>
              {filtered.length ? (
                <ul className="catalog-genre-picker-list" role="listbox">
                  {filtered.map((g) => {
                    const active = selectedGenres.some(
                      (s) => s.toLowerCase() === g.name.toLowerCase(),
                    );
                    return (
                      <li key={g.name}>
                        <Link
                          href={genreHref(g.name)}
                          role="option"
                          aria-selected={active}
                          className={`catalog-genre-picker-item ${active ? "is-active" : ""}`}
                          scroll={false}
                        >
                          <span className="catalog-genre-picker-item-name">
                            {formatGenreLabel(g.name)}
                          </span>
                          {typeof g.count === "number" ? (
                            <span className="catalog-genre-picker-item-count">
                              {g.count}
                            </span>
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="catalog-genre-picker-empty">Ничего не найдено</p>
              )}
            </div>
            <p className="catalog-genre-picker-meta">
              {needle
                ? `${filtered.length} из ${genres.length}`
                : `${genres.length} жанров`}
              {selectedCount ? ` · выбрано ${selectedCount}` : ""}
            </p>
          </div>
        </>,
        document.body,
      )
    : null;

  return (
    <div className="catalog-genre-picker" ref={rootRef}>
      <button
        type="button"
        ref={triggerRef}
        className={`catalog-chip catalog-chip--more ${selectedCount ? "is-active" : ""} ${open ? "is-open" : ""}`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen((v) => !v)}
      >
        <span>Все жанры</span>
        {selectedCount ? (
          <span className="catalog-genre-picker-badge">{selectedCount}</span>
        ) : null}
        <span className="catalog-genre-picker-caret" aria-hidden>
          ▾
        </span>
      </button>
      {menu}
    </div>
  );
}

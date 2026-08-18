"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimeCard } from "@/components/anime-card";
import type { ShikimoriAnime } from "@/lib/shikimori/client";

const ROW_HEIGHT = 300;
const OVERSCAN_ROWS = 2;
const VIRTUALIZE_THRESHOLD = 24;

function useColumnCount(containerRef: React.RefObject<HTMLElement | null>) {
  const [cols, setCols] = useState(2);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    function measure() {
      const w = el!.clientWidth;
      if (w >= 1280) setCols(7);
      else if (w >= 1024) setCols(6);
      else if (w >= 768) setCols(4);
      else if (w >= 640) setCols(3);
      else setCols(2);
    }

    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [containerRef]);

  return cols;
}

export function VirtualAnimeGrid({
  items,
  empty = "Ничего не найдено",
  showRanks = false,
}: {
  items: ShikimoriAnime[];
  empty?: string;
  showRanks?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const cols = useColumnCount(wrapRef);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportH, setViewportH] = useState(800);

  useEffect(() => {
    function onScroll() {
      setScrollTop(window.scrollY);
    }
    function onResize() {
      setViewportH(window.innerHeight);
    }
    onScroll();
    onResize();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const useVirtual = items.length >= VIRTUALIZE_THRESHOLD;
  const rowCount = Math.ceil(items.length / cols);

  const { offsetTop, visibleItems, totalHeight, startIndex } = useMemo(() => {
    if (!useVirtual || !wrapRef.current) {
      return {
        offsetTop: 0,
        visibleItems: items.map((anime, index) => ({ anime, index })),
        totalHeight: 0,
        startIndex: 0,
      };
    }

    const rect = wrapRef.current.getBoundingClientRect();
    const top = rect.top + scrollTop;
    const relScroll = Math.max(0, scrollTop - top);
    const firstRow = Math.max(0, Math.floor(relScroll / ROW_HEIGHT) - OVERSCAN_ROWS);
    const visibleRows =
      Math.ceil(viewportH / ROW_HEIGHT) + OVERSCAN_ROWS * 2;
    const lastRow = Math.min(rowCount, firstRow + visibleRows);
    const start = firstRow * cols;
    const end = Math.min(items.length, lastRow * cols);
    const slice = items.slice(start, end).map((anime, i) => ({
      anime,
      index: start + i,
    }));

    return {
      offsetTop: firstRow * ROW_HEIGHT,
      visibleItems: slice,
      totalHeight: rowCount * ROW_HEIGHT,
      startIndex: start,
    };
  }, [useVirtual, items, cols, scrollTop, viewportH, rowCount]);

  const onGridRef = useCallback((node: HTMLDivElement | null) => {
    wrapRef.current = node;
  }, []);

  if (!items.length) {
    return <p className="text-[var(--muted)]">{empty}</p>;
  }

  if (!useVirtual) {
    return (
      <div
        ref={onGridRef}
        className="anime-grid grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7"
      >
        {items.map((anime, index) => (
          <div key={anime.id} className="min-w-0 w-full">
            <AnimeCard anime={anime} rank={showRanks ? index + 1 : undefined} />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div ref={onGridRef} style={{ height: totalHeight, position: "relative" }}>
      <div
        className="anime-grid grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 xl:grid-cols-7"
        style={{
          position: "absolute",
          top: offsetTop,
          left: 0,
          right: 0,
        }}
      >
        {visibleItems.map(({ anime, index }) => (
          <div key={anime.id} className="min-w-0 w-full" style={{ minHeight: ROW_HEIGHT - 12 }}>
            <AnimeCard anime={anime} rank={showRanks ? index + 1 : undefined} />
          </div>
        ))}
      </div>
      <span className="sr-only">
        Показано {visibleItems.length} из {items.length}, с {startIndex + 1}
      </span>
    </div>
  );
}

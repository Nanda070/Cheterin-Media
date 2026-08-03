"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

/** Horizontal poster/chip rail with touch scroll + optional prev/next arrows. */
export function CarouselRail({
  children,
  className = "",
  ariaLabel = "Прокрутить список",
}: {
  children: ReactNode;
  className?: string;
  ariaLabel?: string;
}) {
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
    const mo = new MutationObserver(updateScrollHints);
    mo.observe(el, { childList: true, subtree: true });
    // Recheck after images/fonts settle.
    const t = window.setTimeout(updateScrollHints, 120);
    return () => {
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      mo.disconnect();
      window.clearTimeout(t);
    };
  }, [updateScrollHints]);

  const scrollByDir = (dir: -1 | 1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({
      left: dir * Math.max(200, el.clientWidth * 0.75),
      behavior: "smooth",
    });
  };

  return (
    <div
      className={`carousel-container ${canLeft ? "has-left" : ""} ${canRight ? "has-right" : ""}`}
    >
      {canLeft ? (
        <button
          type="button"
          className="carousel-nav carousel-nav--left"
          aria-label={`${ariaLabel}: назад`}
          onClick={() => scrollByDir(-1)}
        >
          ‹
        </button>
      ) : null}
      <div ref={scrollerRef} className={`anime-carousel ${className}`.trim()}>
        {children}
      </div>
      {canRight ? (
        <button
          type="button"
          className="carousel-nav carousel-nav--right"
          aria-label={`${ariaLabel}: вперёд`}
          onClick={() => scrollByDir(1)}
        >
          ›
        </button>
      ) : null}
    </div>
  );
}

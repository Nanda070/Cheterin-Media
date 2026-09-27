"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import {
  focusTvIndex,
  getTvFocusables,
  moveTvFocus,
} from "@/lib/tv/focus";

/**
 * D-pad spatial navigation over focusable children marked `data-tv-focus`.
 * `cols` must match the CSS grid column count.
 */
export function TvFocusGrid({
  cols,
  children,
  className,
  autofocus = true,
  label,
}: {
  cols: number;
  children: ReactNode;
  className?: string;
  autofocus?: boolean;
  label?: string;
}) {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autofocus) return;
    const id = window.setTimeout(() => {
      const items = getTvFocusables(rootRef.current);
      if (items.length && !rootRef.current?.contains(document.activeElement)) {
        focusTvIndex(items, 0);
      }
    }, 40);
    return () => window.clearTimeout(id);
  }, [autofocus, children]);

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowRight" &&
        e.key !== "ArrowUp" &&
        e.key !== "ArrowDown"
      ) {
        return;
      }
      const items = getTvFocusables(rootRef.current);
      const active = document.activeElement as HTMLElement | null;
      const idx = active ? items.indexOf(active) : -1;
      if (idx < 0) {
        if (items[0]) {
          e.preventDefault();
          focusTvIndex(items, 0);
        }
        return;
      }
      const moved = moveTvFocus(items, idx, e.key, cols);
      if (moved != null) e.preventDefault();
    },
    [cols],
  );

  return (
    <div
      ref={rootRef}
      role="list"
      aria-label={label}
      className={className}
      onKeyDown={onKeyDown}
    >
      {children}
    </div>
  );
}

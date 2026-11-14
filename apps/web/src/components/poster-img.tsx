"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Card poster with graceful fallbacks: when an image fails (CDN stub,
 * relay 502, offline) try the next source, then show the title tile
 * instead of a broken-image icon.
 */
export function PosterImg({
  src,
  fallbacks,
  alt,
  className,
}: {
  src: string | undefined;
  fallbacks?: (string | undefined)[];
  alt: string;
  className?: string;
}) {
  const sources = [src, ...(fallbacks || [])].filter((s): s is string => Boolean(s));
  const [index, setIndex] = useState(0);
  const current = sources[index];
  const imgRef = useRef<HTMLImageElement>(null);

  // SSR <img> may fail before hydration attaches onError — catch that case.
  useEffect(() => {
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth === 0) setIndex((i) => i + 1);
  }, [current]);

  if (!current) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--card)] p-3 text-center text-xs text-[var(--muted)]">
        {alt}
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={current}
      ref={imgRef}
      src={current}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => setIndex((i) => i + 1)}
    />
  );
}

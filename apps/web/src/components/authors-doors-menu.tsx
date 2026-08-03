"use client";

import { useEffect, useRef, useState } from "react";

const DOORS = [
  { label: "Snowdin · ночь", href: "https://cheterin.online/sans" },
  { label: "Waterfall", href: "https://cheterin.online/waterfall" },
  { label: "The Core", href: "https://cheterin.online/core" },
  { label: "Зал суда", href: "https://cheterin.online/judgment" },
] as const;

export function AuthorsDoorsMenu() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function onDoc(e: MouseEvent) {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative mt-4" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-white/70 transition hover:bg-white/[.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Меню"
      >
        <svg className="h-4 w-5" viewBox="0 0 20 8" fill="currentColor" aria-hidden>
          <circle cx="3" cy="4" r="1.6" />
          <circle cx="10" cy="4" r="1.6" />
          <circle cx="17" cy="4" r="1.6" />
        </svg>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+6px)] z-30 min-w-[11.5rem] overflow-hidden rounded-xl border border-[var(--card-border)] bg-[#121212]/98 py-1.5 shadow-xl backdrop-blur-xl"
        >
          {DOORS.map((door) => (
            <a
              key={door.href}
              href={door.href}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={() => setOpen(false)}
              className="block px-3.5 py-2 text-sm text-[var(--accent)] transition hover:bg-white/[.04] hover:text-[var(--accent-2)]"
            >
              {door.label}
            </a>
          ))}
        </div>
      ) : null}
    </div>
  );
}

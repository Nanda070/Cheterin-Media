"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

const CREDITS: ReactNode[] = [
  <>
    Талисман на удачу - Rui discord:{" "}
    <span className="text-white/85">batrew</span>
  </>,
  "кофе (промышленными объёмами)",
  "недосып",
  "git push --force (один раз. больше никогда.)",
  "тот самый зелёный тест",
  "…Toby?",
];

export function AuthorsCreditsMenu() {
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
    <div className="relative mt-4 inline-block" ref={rootRef}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-white/70 transition hover:bg-white/[.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label="Также помогали"
      >
        <svg className="h-4 w-5" viewBox="0 0 20 8" fill="currentColor" aria-hidden>
          <circle cx="3" cy="4" r="1.6" />
          <circle cx="10" cy="4" r="1.6" />
          <circle cx="17" cy="4" r="1.6" />
        </svg>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label="Также помогали"
          className="absolute left-0 top-[calc(100%+8px)] z-40 w-[min(22rem,calc(100vw-2rem))] rounded-xl border border-[var(--card-border)] bg-[#121212]/98 px-4 py-3.5 shadow-xl backdrop-blur-xl"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
            Также помогали
          </p>
          <ul className="mt-3 space-y-2 text-sm leading-snug text-[var(--muted)]">
            {CREDITS.map((item, index) => (
              <li key={index}>{item}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

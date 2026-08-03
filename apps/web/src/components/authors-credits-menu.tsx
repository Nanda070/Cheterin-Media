"use client";

import { useId, useState, type ReactNode } from "react";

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
  const panelId = useId();

  return (
    <div className="mt-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-white/70 transition hover:bg-white/[.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label="Также помогали"
      >
        <svg className="h-4 w-5" viewBox="0 0 20 8" fill="currentColor" aria-hidden>
          <circle cx="3" cy="4" r="1.6" />
          <circle cx="10" cy="4" r="1.6" />
          <circle cx="17" cy="4" r="1.6" />
        </svg>
      </button>

      <div
        id={panelId}
        role="region"
        aria-label="Также помогали"
        className="grid transition-[grid-template-rows] duration-300 ease-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden">
          <div
            className={`mt-3 rounded-xl border border-[var(--card-border)] bg-[#121212] px-4 py-3.5 transition-opacity duration-300 ${
              open ? "opacity-100" : "opacity-0"
            }`}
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
        </div>
      </div>
    </div>
  );
}

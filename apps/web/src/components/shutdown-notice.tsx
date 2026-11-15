"use client";

import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";

const STORAGE_KEY = "chetmedia:shutdown-notice:v1";

/** True once the visitor has closed the announcement (or storage is blocked). */
export function shutdownNoticeSeen(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

/**
 * One-time announcement about the project's planned shutdown — shown to every
 * visitor (guests included) on their first page view, never again after closing.
 * Portaled above all chrome like WhatsNewBanner (which waits until this is seen).
 */
export function ShutdownNotice() {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (shutdownNoticeSeen()) return;
    const raf = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  function dismiss() {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      /* blocked storage — hide for this page view */
    }
    setOpen(false);
  }

  if (!open) return null;

  return createPortal(
    <div
      className="cm-shutdown-backdrop fixed inset-0 z-[1100] flex items-end justify-center bg-black/75 p-4 backdrop-blur-sm sm:items-center"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="cm-shutdown-card relative w-full max-w-lg overflow-hidden rounded-3xl border border-white/[.08] bg-[var(--card)] shadow-[0_30px_80px_-20px_rgba(0,0,0,.8)]"
      >
        {/* Accent glow */}
        <div
          className="pointer-events-none absolute -top-24 left-1/2 h-48 w-[120%] -translate-x-1/2 rounded-full bg-[var(--accent)] opacity-25 blur-3xl"
          aria-hidden
        />
        <div className="h-1 w-full bg-gradient-to-r from-transparent via-[var(--accent)] to-transparent" aria-hidden />

        <div className="relative px-6 pb-6 pt-7 sm:px-8 sm:pb-8">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[var(--accent)]/30 bg-[var(--accent)]/10 text-[var(--accent)]">
            <svg viewBox="0 0 24 24" className="h-7 w-7" fill="currentColor" aria-hidden>
              <path d="M12 21s-7.5-4.6-10-9.3C.4 8.6 2.1 4.5 6 4.5c2.2 0 3.6 1.2 4.5 2.5.3.4.7.7 1.5.7s1.2-.3 1.5-.7c.9-1.3 2.3-2.5 4.5-2.5 3.9 0 5.6 4.1 4 7.2C19.5 16.4 12 21 12 21z" />
            </svg>
          </div>

          <p className="mt-5 text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-[var(--accent)]">
            Важное объявление
          </p>
          <h2
            id={titleId}
            className="mt-2 text-center font-logo text-xl font-bold leading-tight text-white sm:text-2xl"
          >
            О будущем Chet<span className="text-[var(--accent)]">Media</span>
          </h2>

          <div className="mt-5 space-y-3 text-center text-[15px] leading-relaxed text-[var(--muted-2)]">
            <p>
              Друзья, последние 9&nbsp;месяцев мы развивали этот проект для вас, но
              из-за низкой активности вынуждены принять непростое решение:{" "}
              <span className="font-semibold text-white">
                в конце этого месяца Chetmedia, скорее всего, прекратит свою работу.
              </span>
            </p>
            <p>Спасибо каждому, кто заходил, смотрел и поддерживал нас всё это время.</p>
          </div>

          <button
            ref={closeRef}
            type="button"
            className="btn btn-primary mt-7 w-full justify-center text-sm"
            onClick={dismiss}
          >
            Спасибо, понятно
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

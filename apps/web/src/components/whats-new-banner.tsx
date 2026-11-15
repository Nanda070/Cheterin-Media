"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import {
  clientTrueSnapshot,
  serverFalseSnapshot,
  subscribeNever,
} from "@/lib/react/client-store";
import { shutdownNoticeSeen } from "@/components/shutdown-notice";
import { WHATS_NEW, whatsNewStorageKey } from "@/lib/whats-new";

const LEGACY_STORAGE_KEY = "chetmedia:whats-new:dismissed";

function isDismissed(): boolean {
  try {
    return localStorage.getItem(whatsNewStorageKey()) === "1";
  } catch {
    return false;
  }
}

function markDismissed() {
  try {
    localStorage.setItem(whatsNewStorageKey(), "1");
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {
    // Private mode / blocked storage — still hide for this session.
  }
}

/**
 * One-time «Что нового» sheet on site entry.
 * Opens when the release-scoped key is missing; dismissed when value is `"1"`.
 *
 * Portaled to `document.body` with z-[1100] so it sits above mobile header
 * (z-850), nav-progress (z-200), and other chrome — not trapped under them.
 */
export function WhatsNewBanner() {
  const mounted = useSyncExternalStore(
    subscribeNever,
    clientTrueSnapshot,
    serverFalseSnapshot,
  );
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!mounted) return;
    if (!WHATS_NEW.id || !WHATS_NEW.items.length) return;
    if (isDismissed()) return;
    // Never stack two modals — the shutdown announcement goes first.
    if (!shutdownNoticeSeen()) return;
    // Defer one frame so first paint / hydration finish before overlay.
    const raf = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(raf);
  }, [mounted]);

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
    markDismissed();
    setOpen(false);
  }

  if (!mounted || !open) return null;

  const heading = WHATS_NEW.title?.trim() || "Что нового";

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/70 p-4 sm:items-center"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className="flex max-h-[min(85dvh,36rem)] w-full max-w-md flex-col rounded-2xl border border-white/[.08] bg-[var(--card)] p-5 shadow-2xl"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]">
          Обновление
        </p>
        <h2
          id={titleId}
          className="mt-1.5 font-logo text-xl font-bold text-white"
        >
          {heading}
        </h2>
        {WHATS_NEW.publishedAt ? (
          <p className="mt-1 text-xs text-[var(--muted)]">{WHATS_NEW.publishedAt}</p>
        ) : null}

        <ul className="mt-4 min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain text-sm leading-snug text-[var(--muted-2)]">
          {WHATS_NEW.items.map((item) => (
            <li key={item} className="flex gap-2.5">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]"
                aria-hidden
              />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="mt-5 flex shrink-0 justify-end">
          <button
            ref={closeRef}
            type="button"
            className="btn btn-primary text-sm"
            onClick={dismiss}
          >
            Понятно
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

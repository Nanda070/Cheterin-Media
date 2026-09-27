"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import {
  type CookieConsentChoice,
  hasAnyCookieConsent,
  writeCookieConsent,
} from "@/lib/cookies/consent";

function subscribeConsent(onStoreChange: () => void) {
  window.addEventListener("chetmedia:cookie-consent", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("chetmedia:cookie-consent", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function CookieConsentBanner() {
  const show = useSyncExternalStore(
    subscribeConsent,
    () => !hasAnyCookieConsent(),
    () => false,
  );

  function accept(choice: CookieConsentChoice) {
    writeCookieConsent(choice);
    window.dispatchEvent(
      new CustomEvent("chetmedia:cookie-consent", { detail: { choice } }),
    );
  }

  if (!show) return null;

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-[calc(3.75rem+env(safe-area-inset-bottom))] z-[80] px-3 md:bottom-4"
      role="dialog"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-desc"
    >
      <div className="pointer-events-auto relative mx-auto max-w-3xl overflow-hidden rounded-2xl border border-white/[.1] bg-[#121212]/96 shadow-xl backdrop-blur">
        <div className="pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-[var(--accent)]/15 blur-2xl" />
        <div className="relative flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5 sm:py-4">
          <div className="min-w-0 flex-1">
            <p
              id="cookie-consent-title"
              className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--accent)]"
            >
              Cookies
            </p>
            <p id="cookie-consent-desc" className="mt-1 text-sm leading-relaxed text-[var(--muted)]">
              Мы используем необходимые cookies для входа и работы сайта. Необязательные — только
              после вашего согласия.{" "}
              <Link
                href="/legal/cookies"
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Подробнее
              </Link>
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn btn-ghost !rounded-xl !px-3 !py-1.5 text-xs"
              onClick={() => accept("necessary")}
            >
              Только необходимые
            </button>
            <button
              type="button"
              className="btn btn-primary !rounded-xl !px-3 !py-1.5 text-xs"
              onClick={() => accept("all")}
            >
              Принять все
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

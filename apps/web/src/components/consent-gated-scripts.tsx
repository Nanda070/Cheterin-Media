"use client";

/**
 * Loads non-essential / analytics scripts only after cookie consent `"all"`.
 * ChetMedia currently has no third-party analytics pixels — this is the hook
 * for future trackers so they stay gated by default.
 */

import { useSyncExternalStore } from "react";
import { hasAnalyticsConsent } from "@/lib/cookies/consent";

function subscribeConsent(onStoreChange: () => void) {
  window.addEventListener("chetmedia:cookie-consent", onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener("chetmedia:cookie-consent", onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function ConsentGatedScripts() {
  const allowed = useSyncExternalStore(
    subscribeConsent,
    hasAnalyticsConsent,
    () => false,
  );

  if (!allowed) return null;

  // No third-party analytics wired yet. When adding (e.g. Yandex.Metrika),
  // mount scripts here only — never in root layout unconditionally.
  return null;
}

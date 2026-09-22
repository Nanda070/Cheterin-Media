"use client";

/**
 * Loads non-essential / analytics scripts only after cookie consent `"all"`.
 * ChetMedia currently has no third-party analytics pixels — this is the hook
 * for future trackers so they stay gated by default.
 */

import { useEffect, useState } from "react";
import {
  type CookieConsentChoice,
  hasAnalyticsConsent,
  readCookieConsent,
} from "@/lib/cookies/consent";

export function ConsentGatedScripts() {
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    setAllowed(hasAnalyticsConsent());
    const onConsent = (e: Event) => {
      const detail = (e as CustomEvent<{ choice?: CookieConsentChoice }>).detail;
      const choice = detail?.choice ?? readCookieConsent();
      setAllowed(choice === "all");
    };
    window.addEventListener("chetmedia:cookie-consent", onConsent);
    return () => window.removeEventListener("chetmedia:cookie-consent", onConsent);
  }, []);

  if (!allowed) return null;

  // No third-party analytics wired yet. When adding (e.g. Yandex.Metrika),
  // mount scripts here only — never in root layout unconditionally.
  return null;
}

/**
 * Cookie / storage consent for ChetMedia.
 *
 * Stable key — do not version-bump casually; users must not re-see the banner
 * after accept/dismiss. Value is `"all"` | `"necessary"`.
 */

export const COOKIE_CONSENT_STORAGE_KEY = "chetmedia_cookie_consent";
export const COOKIE_CONSENT_COOKIE = "chetmedia_cookie_consent";

export type CookieConsentChoice = "all" | "necessary";

const MAX_AGE_SEC = 60 * 60 * 24 * 400; // ~400 days

export function isCookieConsentChoice(v: unknown): v is CookieConsentChoice {
  return v === "all" || v === "necessary";
}

/** Read consent from localStorage, then cookie (client only). */
export function readCookieConsent(): CookieConsentChoice | null {
  if (typeof window === "undefined") return null;
  try {
    const ls = localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY);
    if (isCookieConsentChoice(ls)) return ls;
  } catch {
    /* ignore */
  }
  try {
    const match = document.cookie
      .split(";")
      .map((c) => c.trim())
      .find((c) => c.startsWith(`${COOKIE_CONSENT_COOKIE}=`));
    if (!match) return null;
    const value = decodeURIComponent(match.slice(COOKIE_CONSENT_COOKIE.length + 1));
    return isCookieConsentChoice(value) ? value : null;
  } catch {
    return null;
  }
}

export function writeCookieConsent(choice: CookieConsentChoice): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, choice);
  } catch {
    /* ignore */
  }
  try {
    document.cookie = `${COOKIE_CONSENT_COOKIE}=${encodeURIComponent(choice)};path=/;max-age=${MAX_AGE_SEC};samesite=lax`;
  } catch {
    /* ignore */
  }
}

/** Non-essential / analytics scripts may run only after `"all"`. */
export function hasAnalyticsConsent(): boolean {
  return readCookieConsent() === "all";
}

export function hasAnyCookieConsent(): boolean {
  return readCookieConsent() !== null;
}

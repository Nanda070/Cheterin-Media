import { getGuestPrefs, setGuestPrefs } from "@/lib/guest/storage";

/** Cookie + guest storage key for search/top franchise collapse. */
export const FRANCHISE_COLLAPSE_COOKIE = "chetmedia_sfc";

const COOKIE_MAX_AGE = 60 * 60 * 24 * 400;

export function franchiseCollapseCookieValue(enabled: boolean): string {
  return enabled ? "1" : "0";
}

export function parseFranchiseCollapseFlag(
  raw: string | null | undefined,
): boolean | null {
  if (raw == null) return null;
  const v = String(raw).trim().toLowerCase();
  if (v === "1" || v === "collapse" || v === "true") return true;
  if (v === "0" || v === "flat" || v === "false") return false;
  return null;
}

/**
 * Resolve franchise-collapse mode for search/top.
 * Query override → logged-in user DB pref → guest cookie → flat.
 */
export function resolveSearchFranchiseCollapse(opts: {
  userCollapse?: boolean | number | null;
  forceMode?: string | null;
  cookieValue?: string | null;
}): boolean {
  const forced = parseFranchiseCollapseFlag(opts.forceMode);
  if (forced != null) return forced;

  if (opts.userCollapse != null) {
    return Boolean(opts.userCollapse);
  }

  const fromCookie = parseFranchiseCollapseFlag(opts.cookieValue);
  if (fromCookie != null) return fromCookie;

  return false;
}

export function franchiseCollapseCookieOptions(enabled: boolean) {
  return {
    name: FRANCHISE_COLLAPSE_COOKIE,
    value: franchiseCollapseCookieValue(enabled),
    path: "/",
    maxAge: COOKIE_MAX_AGE,
    sameSite: "lax" as const,
  };
}

/** Client: sync guest localStorage + readable cookie after a settings change. */
export function syncFranchiseCollapseClient(enabled: boolean) {
  if (typeof window === "undefined") return;
  setGuestPrefs({ searchFranchiseCollapse: enabled });
  document.cookie = `${FRANCHISE_COLLAPSE_COOKIE}=${franchiseCollapseCookieValue(enabled)};path=/;max-age=${COOKIE_MAX_AGE};samesite=lax`;
}

export function readFranchiseCollapseClient(): boolean {
  if (typeof window === "undefined") return false;
  const prefs = getGuestPrefs();
  if (typeof prefs.searchFranchiseCollapse === "boolean") {
    return prefs.searchFranchiseCollapse;
  }
  const match = document.cookie
    .split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${FRANCHISE_COLLAPSE_COOKIE}=`));
  if (match) {
    const parsed = parseFranchiseCollapseFlag(
      match.slice(FRANCHISE_COLLAPSE_COOKIE.length + 1),
    );
    if (parsed != null) return parsed;
  }
  return false;
}

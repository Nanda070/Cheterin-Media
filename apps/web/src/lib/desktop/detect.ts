/** Desktop shell detection (UA / query / injected bridge). */

export const DESKTOP_SHELL_UA_MARK = "ChetMediaDesktop/";

export function isDesktopShellUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return ua.includes(DESKTOP_SHELL_UA_MARK);
}

/** `?desktop=1` debug / bridge hint (parity with `?tv=1`). */
export function hasDesktopQuery(
  desktop: string | string[] | null | undefined,
): boolean {
  if (desktop == null) return false;
  const raw = Array.isArray(desktop) ? desktop[0] : desktop;
  return raw === "1" || raw === "true";
}

export type ChetMediaDesktopBridge = {
  version?: string;
  postPresence?: (payload: unknown) => unknown;
  clearPresence?: () => unknown;
};

export function getDesktopBridge(): ChetMediaDesktopBridge | null {
  if (typeof window === "undefined") return null;
  const w = window as Window & { ChetMediaDesktop?: ChetMediaDesktopBridge };
  return w.ChetMediaDesktop ?? null;
}

/**
 * True when running inside the desktop WebView shell (or debug `?desktop=1`).
 * Ordinary browsers stay false — no Presence spam.
 */
export function isDesktopShellRuntime(): boolean {
  if (typeof window === "undefined") return false;
  if (getDesktopBridge()) return true;
  if (isDesktopShellUserAgent(navigator.userAgent)) return true;
  try {
    return hasDesktopQuery(new URLSearchParams(window.location.search).get("desktop"));
  } catch {
    return false;
  }
}

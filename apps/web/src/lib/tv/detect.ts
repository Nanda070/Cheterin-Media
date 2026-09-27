/** TV mode detection helpers (path primary; `?tv=1` debug; UA hint from shell). */

export const TV_SHELL_UA_MARK = "ChetMediaTVShell/";

export function isTvPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/tv" || pathname.startsWith("/tv/");
}

export function hasTvQuery(tv: string | string[] | null | undefined): boolean {
  if (tv == null) return false;
  const raw = Array.isArray(tv) ? tv[0] : tv;
  return raw === "1" || raw === "true";
}

export function isTvShellUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  return ua.includes(TV_SHELL_UA_MARK);
}

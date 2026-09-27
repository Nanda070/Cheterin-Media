/** TV UI paths — keep shell `TV_START_URL` (`/tv`) and site routes in sync. */

export function tvHomeHref(page?: number): string {
  if (page && page > 1) return `/tv?page=${page}`;
  return "/tv";
}

export function tvTitleHref(slug: string): string {
  return `/tv/${encodeURIComponent(slug)}`;
}

export function tvWatchHref(slug: string, episode: number): string {
  return `/tv/${encodeURIComponent(slug)}/${episode}`;
}

export function tvSearchHref(q?: string): string {
  const trimmed = q?.trim();
  if (trimmed) {
    return `/tv/search?q=${encodeURIComponent(trimmed)}`;
  }
  return "/tv/search";
}

export function tvLoginHref(next?: string): string {
  if (next && next !== "/tv" && next.startsWith("/tv")) {
    return `/tv/login?next=${encodeURIComponent(next)}`;
  }
  return "/tv/login";
}

/** Map a normal site path to its TV counterpart when `?tv=1` is used. */
export function mapPathToTv(pathname: string): string | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (path === "/search") return "/tv/search";
  if (path === "/login") return "/tv/login";
  if (path === "/" || path === "/catalog" || path === "/top") {
    return "/tv";
  }
  const anime = path.match(/^\/anime\/([^/]+)$/);
  if (anime?.[1]) return tvTitleHref(decodeURIComponent(anime[1]));
  const watch = path.match(/^\/watch\/([^/]+)\/(\d+)$/);
  if (watch?.[1] && watch[2]) {
    return tvWatchHref(decodeURIComponent(watch[1]), Number(watch[2]));
  }
  if (path.startsWith("/tv")) return null;
  return "/tv";
}

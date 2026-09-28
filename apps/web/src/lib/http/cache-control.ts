/**
 * API Cache-Control policy (Phase G).
 *
 * Mutable `/api/*` responses must not be cached at Cloudflare / shared caches.
 * Static upload GETs (avatars, banners, thread files) keep route-level public cache.
 */

/** Prefer private+no-store so shared CDNs never store auth/resolve/progress bodies. */
export const API_CACHE_CONTROL_NO_STORE = "private, no-store";

/**
 * Paths that intentionally set public Cache-Control on the Route Handler.
 * Keep in sync with avatar / banner / threads file routes.
 */
const STATIC_API_CACHE_ALLOWLIST: RegExp[] = [
  /^\/api\/avatar\/[0-9a-f-]{36}\/?$/i,
  /^\/api\/profile\/banner\/[0-9a-f-]{36}\/?$/i,
  /^\/api\/threads\/file\/[^/]+\/?$/i,
];

export function isStaticApiCacheAllowlisted(pathname: string): boolean {
  const path = pathname.split("?")[0] || pathname;
  return STATIC_API_CACHE_ALLOWLIST.some((re) => re.test(path));
}

/**
 * Cache-Control value for a pathname, or `null` when we should not set one
 * (non-API, or allowlisted static media).
 */
export function apiCacheControlForPath(pathname: string): string | null {
  const path = pathname.split("?")[0] || pathname;
  if (!path.startsWith("/api/")) return null;
  if (isStaticApiCacheAllowlisted(path)) return null;
  return API_CACHE_CONTROL_NO_STORE;
}

/** Set Cache-Control on a Headers object when the path is a mutable API route. */
export function applyApiCacheControl(headers: Headers, pathname: string): void {
  const value = apiCacheControlForPath(pathname);
  if (value) headers.set("Cache-Control", value);
}

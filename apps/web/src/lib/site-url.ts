/** Public site origin for absolute redirects (OAuth, emails). Never use req.url behind a reverse proxy. */
export function getSiteOrigin(): string {
  const raw =
    process.env.SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "http://127.0.0.1:3000";
  return raw.replace(/\/+$/, "");
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "127.0.0.1" || h === "localhost" || h === "0.0.0.0" || h === "::1";
}

/** True when SITE_URL / NEXT_PUBLIC_SITE_URL points at a non-loopback public origin. */
export function hasPublicSiteOrigin(): boolean {
  const raw =
    process.env.SITE_URL?.trim() || process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (!raw) return false;
  try {
    return !isLoopbackHost(new URL(raw).hostname);
  } catch {
    return false;
  }
}

export function absoluteUrl(path: string): string {
  const origin = getSiteOrigin();
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${normalized}`;
}

/**
 * Absolute URL for external embeds (Discord, etc.).
 * Returns null when the only available origin is loopback — avoids posting 127.0.0.1 image URLs.
 * Already-absolute non-loopback URLs are returned as-is.
 */
export function absolutePublicUrl(path: string): string | null {
  const trimmed = path.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      if (isLoopbackHost(new URL(trimmed).hostname)) return null;
      return trimmed;
    } catch {
      return null;
    }
  }

  if (!hasPublicSiteOrigin()) return null;
  return absoluteUrl(trimmed);
}

export function getDiscordRedirectUri(): string {
  return (
    process.env.DISCORD_REDIRECT_URI?.trim() ||
    `${getSiteOrigin()}/api/auth/discord/callback`
  );
}

export function getShikimoriRedirectUri(): string {
  return (
    process.env.SHIKIMORI_OAUTH_REDIRECT_URI?.trim() ||
    `${getSiteOrigin()}/api/auth/shikimori/callback`
  );
}

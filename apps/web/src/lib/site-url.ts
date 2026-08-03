/** Public site origin for absolute redirects (OAuth, emails). Never use req.url behind a reverse proxy. */
export function getSiteOrigin(): string {
  const raw =
    process.env.SITE_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "http://127.0.0.1:3000";
  return raw.replace(/\/+$/, "");
}

export function absoluteUrl(path: string): string {
  const origin = getSiteOrigin();
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${origin}${normalized}`;
}

export function getDiscordRedirectUri(): string {
  return (
    process.env.DISCORD_REDIRECT_URI?.trim() ||
    `${getSiteOrigin()}/api/auth/discord/callback`
  );
}

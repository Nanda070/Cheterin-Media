/**
 * Post-auth redirect target from form/query `next`.
 * Only same-origin relative paths — blocks open redirects (`//evil`, `https://…`).
 */
export function safeAuthNext(raw: unknown, fallback = "/"): string {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("://") || trimmed.includes("\\")) return fallback;
  if (/[\0-\x1f\x7f]/.test(trimmed)) return fallback;
  if (trimmed.length > 512) return fallback;
  return trimmed;
}

/** Default after-auth landing when the request came from a TV path. */
export function defaultTvAuthNext(): string {
  return "/tv";
}

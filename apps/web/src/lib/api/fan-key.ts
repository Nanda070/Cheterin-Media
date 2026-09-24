/**
 * Fan API key extraction (AUDIT-PLAN D11).
 * Header-only — never read `?key=` (leaks into access logs / Referer / history).
 */
export function fanApiKeyFromRequest(req: Request): string {
  return req.headers.get("x-api-key")?.trim() || "";
}

/** Fan keys are issued as `cm_` + hex. */
export function isFanApiKeyShape(key: string): boolean {
  return key.startsWith("cm_");
}

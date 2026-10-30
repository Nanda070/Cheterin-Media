import { createHmac, timingSafeEqual } from "node:crypto";

/** Partner tag on drop_nights / rooms rows the Val Qauym panel may touch. */
export const VALQAUYM_COMMUNITY = "valqauym";
export const VALQAUYM_CHECK_TTL_MS = 10 * 60 * 1000;
export const VALQAUYM_TIMEOUT_MS = 3000;

type Env = Record<string, string | undefined>;

/** Whole integration is dark unless VALQAUYM_ENABLED is exactly "true". */
export function valqauymEnabled(env: Env = process.env): boolean {
  return env.VALQAUYM_ENABLED?.trim().toLowerCase() === "true";
}

export function valqauymConfig(env: Env = process.env) {
  return {
    enabled: valqauymEnabled(env),
    apiUrl: (env.VALQAUYM_API_URL?.trim() || "https://valqauym.kz").replace(/\/+$/, ""),
    apiKey: env.VALQAUYM_API_KEY?.trim() || "",
    hmacSecret: env.VALQAUYM_HMAC_SECRET?.trim() || "",
  };
}

/** `sha256=<hex HMAC-SHA256(body, secret)>` over the exact bytes sent. */
export function signAttendanceBody(body: string, secret: string): string {
  return `sha256=${createHmac("sha256", secret).update(body, "utf8").digest("hex")}`;
}

/** Constant-time check of the inbound X-Api-Key against VALQAUYM_API_KEY. */
export function valqauymKeyMatches(provided: string | null | undefined, env: Env = process.env) {
  const expected = valqauymConfig(env).apiKey;
  const got = provided?.trim() || "";
  if (!expected || !got) return false;
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

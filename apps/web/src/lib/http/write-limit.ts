import { NextResponse } from "next/server";
import {
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
  rateLimitKey,
  type RateLimitOpts,
} from "@/lib/http/rate-limit";

/**
 * Per-user write limiter for user-content POST/PUT/PATCH routes.
 *
 * Keys by user id when the caller is signed in, otherwise by client IP.
 * Denied requests get `429 { error: "rate_limited", message }` plus
 * `Retry-After` / `X-RateLimit-*` headers.
 */
export async function enforceWriteLimit(
  req: Request,
  route: string,
  opts: RateLimitOpts,
  userId?: string | null,
): Promise<NextResponse | null> {
  const key = userId
    ? rateLimitKey(route, "user", userId)
    : rateLimitKey(route, "ip", clientIpFromHeaders(req));
  const result = await consumeRateLimit(key, opts);
  if (result.allowed) return null;
  return NextResponse.json(
    {
      error: "rate_limited",
      message: "Слишком много запросов. Подождите немного.",
    },
    { status: 429, headers: rateLimitHeaders(result) },
  );
}

/** Per-route write budgets. Keep in sync with `scripts/check-write-limits.ts`. */
export const WRITE_LIMIT = {
  comments: { max: 20, windowMs: 60 * 1000 },
  commentsReport: { max: 15, windowMs: 10 * 60 * 1000 },
  threads: { max: 30, windowMs: 60 * 1000 },
  threadsBulk: { max: 10, windowMs: 60 * 1000 },
  threadsUpload: { max: 10, windowMs: 10 * 60 * 1000 },
  threadsPatch: { max: 30, windowMs: 60 * 1000 },
  reactions: { max: 60, windowMs: 60 * 1000 },
  supportTickets: { max: 5, windowMs: 10 * 60 * 1000 },
  ratings: { max: 60, windowMs: 60 * 1000 },
  ratingsImport: { max: 3, windowMs: 10 * 60 * 1000 },
  collections: { max: 30, windowMs: 60 * 1000 },
  follows: { max: 60, windowMs: 60 * 1000 },
  friends: { max: 30, windowMs: 60 * 1000 },
  vibeCreate: { max: 10, windowMs: 10 * 60 * 1000 },
  vibeCode: { max: 30, windowMs: 60 * 1000 },
} as const satisfies Record<string, RateLimitOpts>;

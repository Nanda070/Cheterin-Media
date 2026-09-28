/**
 * JSON API error helper with request id on body + response header.
 * Prefer for 5xx (auto-logs). Safe for 4xx when you want correlation ids.
 */

import { NextResponse } from "next/server";
import { getRequestIdFromHeaders, REQUEST_ID_HEADER } from "./request-id";
import { reportError } from "./report-error";

export type ApiErrorOpts = {
  error: string;
  status: number;
  /** Optional Zod / validation details (already used on some routes). */
  issues?: unknown;
  /** Underlying cause — logged when status >= 500 (or log: true). */
  cause?: unknown;
  /**
   * Force / suppress structured error log.
   * Default: log only when `status >= 500`.
   */
  log?: boolean;
  route?: string;
  method?: string;
};

/**
 * Build `{ error, requestId, issues? }` JSON with `x-request-id` header.
 */
export function apiErrorResponse(
  req: Request,
  opts: ApiErrorOpts,
): NextResponse {
  const requestId = getRequestIdFromHeaders(req.headers);
  const shouldLog = opts.log ?? opts.status >= 500;
  if (shouldLog) {
    reportError({
      message: opts.error,
      error: opts.cause,
      requestId,
      status: opts.status,
      route: opts.route ?? new URL(req.url).pathname,
      method: opts.method ?? req.method,
    });
  }

  const body: { error: string; requestId: string; issues?: unknown } = {
    error: opts.error,
    requestId,
  };
  if (opts.issues !== undefined) body.issues = opts.issues;

  return NextResponse.json(body, {
    status: opts.status,
    headers: { [REQUEST_ID_HEADER]: requestId },
  });
}

/** Attach `x-request-id` onto an existing NextResponse (e.g. early returns). */
export function withRequestIdHeader(
  res: NextResponse,
  requestId: string,
): NextResponse {
  res.headers.set(REQUEST_ID_HEADER, requestId);
  return res;
}

type RouteHandler = (req: Request) => Response | Promise<Response>;

/**
 * Wrap a Route Handler so unexpected throws become a structured 500
 * (`apiErrorResponse` + `reportError`) instead of a silent Next failure.
 */
export function withApiErrorBoundary(
  route: string,
  handler: RouteHandler,
): RouteHandler {
  return async (req: Request) => {
    try {
      return await handler(req);
    } catch (cause) {
      return apiErrorResponse(req, {
        error: "internal",
        status: 500,
        cause,
        route,
      });
    }
  };
}

import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { requireMaintenanceAllowed } from "@/lib/maintenance/gate";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/observability/request-id";
import { mapPathToTv } from "@/lib/tv/links";

/** Must stay in sync with `lib/features/ab-subject.ts`. */
const AB_GUEST_COOKIE = "chetmedia_ab";

function withRequestId(
  res: NextResponse,
  requestId: string,
): NextResponse {
  res.headers.set(REQUEST_ID_HEADER, requestId);
  return res;
}

/**
 * Next 16 network boundary (replaces deprecated `middleware.ts`).
 * Runs on Node.js — safe for SQLite maintenance reads.
 */
export function proxy(req: NextRequest) {
  const requestId = resolveRequestId(req.headers.get(REQUEST_ID_HEADER));

  // AUDIT-PLAN D2: server-side maintenance gate. Mutating requests
  // (POST/PUT/PATCH/DELETE) are rejected here regardless of client UI.
  const gate = requireMaintenanceAllowed(req.method, req.nextUrl.pathname);
  if (gate.blocked) {
    return withRequestId(
      NextResponse.json(gate.body, {
        status: gate.status,
        headers: { "Retry-After": String(gate.retryAfterSec) },
      }),
      requestId,
    );
  }

  // Phase 3 TV debug: `?tv=1` → `/tv` (and anime/watch counterparts).
  const tvFlag = req.nextUrl.searchParams.get("tv");
  if (
    (tvFlag === "1" || tvFlag === "true") &&
    req.method === "GET" &&
    !req.nextUrl.pathname.startsWith("/tv") &&
    !req.nextUrl.pathname.startsWith("/api/")
  ) {
    const dest = mapPathToTv(req.nextUrl.pathname);
    if (dest) {
      const url = req.nextUrl.clone();
      url.pathname = dest;
      // Drop only `tv`; keep route params (e.g. `/search?q=` → `/tv/search?q=`).
      url.searchParams.delete("tv");
      return withRequestId(NextResponse.redirect(url), requestId);
    }
  }

  // Propagate id into the request so Route Handlers / RSC can read it.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  const res = NextResponse.next({
    request: { headers: requestHeaders },
  });
  res.headers.set(REQUEST_ID_HEADER, requestId);

  const existing = req.cookies.get(AB_GUEST_COOKIE)?.value?.trim();
  if (!existing) {
    res.cookies.set(AB_GUEST_COOKIE, crypto.randomUUID(), {
      path: "/",
      maxAge: 60 * 60 * 24 * 400,
      sameSite: "lax",
      httpOnly: false,
      secure: req.nextUrl.protocol === "https:",
    });
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icons/|api/proxy/hls).*)",
  ],
};

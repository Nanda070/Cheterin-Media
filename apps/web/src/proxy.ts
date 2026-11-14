import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { animeSlugStatus } from "@/lib/anime/title-exists";
import { applyApiCacheControl } from "@/lib/http/cache-control";
import { requireMaintenanceAllowed } from "@/lib/maintenance/gate";
import {
  REQUEST_ID_HEADER,
  resolveRequestId,
} from "@/lib/observability/request-id";
import { isTvShellUserAgent } from "@/lib/tv/detect";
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
/** `/anime/<slug>` → decoded slug; anything deeper or malformed → null. */
function animeSlugFromPath(pathname: string): string | null {
  const m = pathname.match(/^\/anime\/([^/]+)\/?$/);
  if (!m) return null;
  try {
    const slug = decodeURIComponent(m[1]!);
    return slug && slug.length <= 300 ? slug : null;
  } catch {
    return null;
  }
}

/** Hover / viewport prefetches — skip the bridge check for those. */
function isPrefetchRequest(req: NextRequest): boolean {
  return (
    req.headers.has("next-router-prefetch") ||
    req.headers.get("purpose") === "prefetch" ||
    req.headers.get("sec-purpose")?.includes("prefetch") === true
  );
}

export async function proxy(req: NextRequest) {
  const requestId = resolveRequestId(req.headers.get(REQUEST_ID_HEADER));
  const pathname = req.nextUrl.pathname;

  // AUDIT-PLAN D2: server-side maintenance gate. Mutating requests
  // (POST/PUT/PATCH/DELETE) are rejected here regardless of client UI.
  const gate = requireMaintenanceAllowed(req.method, pathname);
  if (gate.blocked) {
    const blocked = NextResponse.json(gate.body, {
      status: gate.status,
      headers: { "Retry-After": String(gate.retryAfterSec) },
    });
    applyApiCacheControl(blocked.headers, pathname);
    return withRequestId(blocked, requestId);
  }

  // Phase 3 TV: `?tv=1` debug OR Android TV shell UA → keep `/tv` counterparts.
  const tvFlag = req.nextUrl.searchParams.get("tv");
  const tvShellUa = isTvShellUserAgent(req.headers.get("user-agent"));
  const wantsTv =
    tvFlag === "1" || tvFlag === "true" || tvShellUa;
  if (
    wantsTv &&
    req.method === "GET" &&
    !pathname.startsWith("/tv") &&
    !pathname.startsWith("/api/") &&
    !pathname.startsWith("/_next/") &&
    !pathname.startsWith("/icons/")
  ) {
    const dest = mapPathToTv(pathname);
    if (dest) {
      const url = req.nextUrl.clone();
      url.pathname = dest;
      // Drop only `tv`; keep route params (e.g. `/search?q=` → `/tv/search?q=`).
      url.searchParams.delete("tv");
      return withRequestId(NextResponse.redirect(url), requestId);
    }
  }

  // Real 404 for missing titles. The page's own notFound() runs after
  // loading.tsx started streaming (HTTP 200 + noindex = soft 404), so the
  // existence check has to happen here, before rendering begins.
  // Same for the page's alias / dead-id redirects: answer a real 308 here.
  const animeSlug = animeSlugFromPath(pathname);
  if (
    animeSlug &&
    (req.method === "GET" || req.method === "HEAD") &&
    !isPrefetchRequest(req)
  ) {
    const status = await animeSlugStatus(animeSlug);
    if (status.kind === "missing") {
      const missing = NextResponse.rewrite(new URL("/_not-found", req.url), {
        status: 404,
      });
      missing.headers.set("Cache-Control", "no-store");
      return withRequestId(missing, requestId);
    }
    if (status.kind === "redirect") {
      const url = req.nextUrl.clone();
      url.pathname = `/anime/${encodeURIComponent(status.to)}`;
      return withRequestId(NextResponse.redirect(url, 308), requestId);
    }
  }

  // Propagate id into the request so Route Handlers / RSC can read it.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(REQUEST_ID_HEADER, requestId);
  const res = NextResponse.next({
    request: { headers: requestHeaders },
  });
  res.headers.set(REQUEST_ID_HEADER, requestId);
  // Phase G: mutable /api/* → private,no-store (avatars/banners/threads allowlisted).
  applyApiCacheControl(res.headers, pathname);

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
    "/((?!_next/static|_next/image|favicon.ico|icons/|api/proxy/hls|api/img/).*)",
  ],
};

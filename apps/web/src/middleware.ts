import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/** Must stay in sync with `lib/features/ab-subject.ts`. */
const AB_GUEST_COOKIE = "chetmedia_ab";

export function middleware(req: NextRequest) {
  const res = NextResponse.next();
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

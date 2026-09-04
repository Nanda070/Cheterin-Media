import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { franchiseCollapseCookieOptions } from "@/lib/search/franchise-pref";

const VALID_DENSITY = new Set(["compact", "comfort"]);
const VALID_SLOTS = new Set([45, 90, 180]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  return NextResponse.json({
    spoilerSafeMode: Boolean(user.spoilerSafeMode),
    spoilerBlockEndPct: user.spoilerBlockEndPct ?? 8,
    searchFranchiseCollapse: Boolean(user.searchFranchiseCollapse),
    eveningSlotMin: user.eveningSlotMin ?? 180,
    eveningExcludeOngoing: Boolean(user.eveningExcludeOngoing),
    quietCatalog: Boolean(user.quietCatalog),
    uiDensity: user.uiDensity || "comfort",
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: {
    uiDensity?: string;
    quietCatalog?: boolean;
    spoilerSafeMode?: boolean;
    spoilerBlockEndPct?: number;
    searchFranchiseCollapse?: boolean;
    eveningSlotMin?: number;
    eveningExcludeOngoing?: boolean;
    notifyChannelPriority?: string | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (typeof body.uiDensity === "string") {
    const density = body.uiDensity.trim();
    if (!VALID_DENSITY.has(density)) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    patch.uiDensity = density;
  }
  if (typeof body.quietCatalog === "boolean") {
    patch.quietCatalog = body.quietCatalog;
  }
  if (typeof body.spoilerSafeMode === "boolean") {
    patch.spoilerSafeMode = body.spoilerSafeMode;
  }
  if (typeof body.spoilerBlockEndPct === "number") {
    patch.spoilerBlockEndPct = Math.min(25, Math.max(3, Math.floor(body.spoilerBlockEndPct)));
  }
  if (typeof body.searchFranchiseCollapse === "boolean") {
    patch.searchFranchiseCollapse = body.searchFranchiseCollapse;
  }
  if (typeof body.eveningSlotMin === "number") {
    if (!VALID_SLOTS.has(body.eveningSlotMin)) {
      return NextResponse.json({ error: "bad_slot" }, { status: 400 });
    }
    patch.eveningSlotMin = body.eveningSlotMin;
  }
  if (typeof body.eveningExcludeOngoing === "boolean") {
    patch.eveningExcludeOngoing = body.eveningExcludeOngoing;
  }
  if (body.notifyChannelPriority === null) {
    patch.notifyChannelPriority = null;
  } else if (typeof body.notifyChannelPriority === "string") {
    try {
      JSON.parse(body.notifyChannelPriority);
      patch.notifyChannelPriority = body.notifyChannelPriority.slice(0, 500);
    } catch {
      return NextResponse.json({ error: "bad_priority" }, { status: 400 });
    }
  }

  if (Object.keys(patch).length <= 1) {
    return NextResponse.json({ error: "nothing_to_update" }, { status: 400 });
  }

  getDb().update(users).set(patch).where(eq(users.id, user.id)).run();

  const res = NextResponse.json({ ok: true, ...patch });
  if (typeof body.searchFranchiseCollapse === "boolean") {
    const cookie = franchiseCollapseCookieOptions(body.searchFranchiseCollapse);
    res.cookies.set(cookie.name, cookie.value, {
      path: cookie.path,
      maxAge: cookie.maxAge,
      sameSite: cookie.sameSite,
    });
  }
  return res;
}

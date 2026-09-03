import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const VIS = new Set(["private", "friends", "followers", "public"]);
const SKINS = new Set(["poster", "compact"]);

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  return NextResponse.json({
    backupEmail: user.backupEmail,
    loginAlertsEnabled: Boolean(user.loginAlertsEnabled),
    autoWatchMinutes: user.autoWatchMinutes,
    shikimoriDailySync: Boolean(user.shikimoriDailySync),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }
  let body: {
    backupEmail?: string | null;
    loginAlertsEnabled?: boolean;
    autoWatchMinutes?: number | null;
    shikimoriDailySync?: boolean;
    profileCardSkin?: string;
    listActivityVisible?: string;
    profilePinnedPartyKind?: string | null;
    profilePinnedPartyRef?: string | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if ("backupEmail" in body) {
    const raw = body.backupEmail;
    if (raw === null || raw === "") {
      patch.backupEmail = null;
    } else if (typeof raw === "string" && raw.includes("@")) {
      patch.backupEmail = raw.trim().slice(0, 200);
    } else {
      return NextResponse.json({ error: "bad_email" }, { status: 400 });
    }
  }
  if (typeof body.loginAlertsEnabled === "boolean") {
    patch.loginAlertsEnabled = body.loginAlertsEnabled;
  }
  if ("autoWatchMinutes" in body) {
    const v = body.autoWatchMinutes;
    if (v === null || v === 0) patch.autoWatchMinutes = null;
    else if (typeof v === "number" && v >= 1 && v <= 120) patch.autoWatchMinutes = Math.floor(v);
    else return NextResponse.json({ error: "bad_minutes" }, { status: 400 });
  }
  if (typeof body.shikimoriDailySync === "boolean") {
    patch.shikimoriDailySync = body.shikimoriDailySync;
  }
  if (typeof body.profileCardSkin === "string" && SKINS.has(body.profileCardSkin)) {
    patch.profileCardSkin = body.profileCardSkin;
  }
  if (typeof body.listActivityVisible === "string" && VIS.has(body.listActivityVisible)) {
    patch.listActivityVisible = body.listActivityVisible;
  }
  if ("profilePinnedPartyKind" in body) {
    const k = body.profilePinnedPartyKind;
    if (k === null || k === "") {
      patch.profilePinnedPartyKind = null;
      patch.profilePinnedPartyRef = null;
    } else if (k === "room" || k === "drop") {
      patch.profilePinnedPartyKind = k;
      if (typeof body.profilePinnedPartyRef === "string" && body.profilePinnedPartyRef.trim()) {
        patch.profilePinnedPartyRef = body.profilePinnedPartyRef.trim().slice(0, 64);
      }
    }
  }

  if (Object.keys(patch).length <= 1) {
    return NextResponse.json({ error: "nothing_to_update" }, { status: 400 });
  }

  getDb().update(users).set(patch).where(eq(users.id, user.id)).run();
  return NextResponse.json({ ok: true });
}

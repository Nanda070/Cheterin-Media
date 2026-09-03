import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const VALID = new Set(["private", "friends", "followers", "public"]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  const body = (await req.json()) as { activityVisible?: string };
  const vis = (body.activityVisible || "").trim();
  if (!VALID.has(vis)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  getDb()
    .update(users)
    .set({ activityVisible: vis, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  return NextResponse.json({ ok: true, activityVisible: vis });
}

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const VALID = new Set(["private", "friends", "followers", "public"]);

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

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

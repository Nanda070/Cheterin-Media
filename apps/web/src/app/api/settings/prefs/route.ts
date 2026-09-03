import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const VALID = new Set(["compact", "comfort"]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: { uiDensity?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const density = (body.uiDensity || "").trim();
  if (!VALID.has(density)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  getDb()
    .update(users)
    .set({ uiDensity: density, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  return NextResponse.json({ ok: true, uiDensity: density });
}

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { valqauymEnabled } from "@/lib/valqauym/config";

/** Toggle the Val Qauym profile badge (show_valqauym_badge). */
export async function POST(req: Request) {
  if (!valqauymEnabled()) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;

  const body = (await req.json().catch(() => null)) as { show?: unknown } | null;
  if (typeof body?.show !== "boolean") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  getDb()
    .update(users)
    .set({ showValqauymBadge: body.show, updatedAt: new Date() })
    .where(eq(users.id, gate.user.id))
    .run();
  return NextResponse.json({ ok: true, show: body.show });
}

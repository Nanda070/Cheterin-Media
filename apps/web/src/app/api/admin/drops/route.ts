import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dropNights } from "@/lib/db/schema";
import { syncDropLifecycle } from "@/lib/drops/lifecycle";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

export async function GET() {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  syncDropLifecycle();
  const rows = getDb()
    .select()
    .from(dropNights)
    .orderBy(desc(dropNights.startsAt))
    .limit(40)
    .all();
  return NextResponse.json({
    drops: rows.map((d) => ({
      id: d.id,
      publicId: d.publicId,
      title: d.title,
      slug: d.slug,
      shikimoriId: d.shikimoriId,
      episode: d.episode,
      poster: d.poster,
      startsAt: d.startsAt.toISOString(),
      roomCode: d.roomCode,
      status: d.status,
    })),
  });
}

export async function PATCH(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: { id?: string; action?: "cancel" | "end" };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const id = (body.id || "").trim();
  if (!id || (body.action !== "cancel" && body.action !== "end")) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const status = body.action === "cancel" ? "cancelled" : "ended";
  getDb()
    .update(dropNights)
    .set({ status, updatedAt: new Date() })
    .where(eq(dropNights.id, id))
    .run();

  return NextResponse.json({ ok: true, status });
}

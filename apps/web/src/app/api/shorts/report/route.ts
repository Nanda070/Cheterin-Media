import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { shortReports, shorts } from "@/lib/db/schema";

export async function POST(req: Request) {
  let body: { publicId?: string; reason?: string };
  try {
    body = (await req.json()) as { publicId?: string; reason?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const publicId = typeof body.publicId === "string" ? body.publicId.trim() : "";
  if (!publicId) {
    return NextResponse.json({ error: "public_id_required" }, { status: 400 });
  }

  const reason =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 500) || null : null;

  const db = getDb();
  const short = db.select().from(shorts).where(eq(shorts.publicId, publicId)).get();
  if (!short || short.status === "deleted") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const user = await getCurrentUser();
  const reporterUserId = user?.id ?? null;

  if (reporterUserId) {
    const existing = db
      .select()
      .from(shortReports)
      .where(
        and(
          eq(shortReports.shortId, short.id),
          eq(shortReports.reporterUserId, reporterUserId),
          eq(shortReports.status, "open"),
        ),
      )
      .get();
    if (existing) {
      return NextResponse.json({ ok: true, already: true, publicId });
    }
  }

  const id = crypto.randomUUID();
  db.insert(shortReports)
    .values({
      id,
      shortId: short.id,
      publicId: short.publicId,
      reporterUserId,
      reason,
      status: "open",
      createdAt: new Date(),
      resolvedAt: null,
      resolvedBy: null,
    })
    .run();

  return NextResponse.json({ ok: true, id, publicId: short.publicId });
}

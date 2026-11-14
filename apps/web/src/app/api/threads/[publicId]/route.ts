import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ publicId: string }> };

/** Soft-delete on site only — Discord message is left as-is. */
export async function DELETE(_req: Request, { params }: Props) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.canModerate) {
    return NextResponse.json({ error: "Только для модераторов" }, { status: 403 });
  }

  const { publicId } = await params;
  const db = getDb();
  const row = db.select().from(threads).where(eq(threads.publicId, publicId)).get();
  if (!row || row.status === "deleted") {
    return NextResponse.json({ error: "Пост не найден" }, { status: 404 });
  }

  db.update(threads)
    .set({ status: "deleted" })
    .where(eq(threads.id, row.id))
    .run();

  return NextResponse.json({ ok: true });
}

/** Admin: pin / unpin / hide / publish. */
export async function PATCH(req: Request, { params }: Props) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.canModerate) {
    return NextResponse.json({ error: "Только для модераторов" }, { status: 403 });
  }

  const limited = await enforceWriteLimit(req, "threads:patch", WRITE_LIMIT.threadsPatch, user.id);
  if (limited) return limited;

  const { publicId } = await params;
  let body: { pinned?: unknown; status?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const db = getDb();
  const row = db.select().from(threads).where(eq(threads.publicId, publicId)).get();
  if (!row || row.status === "deleted") {
    return NextResponse.json({ error: "Пост не найден" }, { status: 404 });
  }

  const patch: { pinned?: boolean; status?: string } = {};
  if (typeof body.pinned === "boolean") patch.pinned = body.pinned;
  if (body.status === "published" || body.status === "hidden") {
    patch.status = body.status;
  }
  if (!Object.keys(patch).length) {
    return NextResponse.json({ error: "Нечего обновлять" }, { status: 400 });
  }

  db.update(threads).set(patch).where(eq(threads.id, row.id)).run();
  return NextResponse.json({ ok: true, ...patch });
}

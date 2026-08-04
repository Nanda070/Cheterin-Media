import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ publicId: string }> };

/** Soft-delete on site only — Discord message is left as-is. */
export async function DELETE(_req: Request, { params }: Props) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "Только для админов" }, { status: 403 });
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

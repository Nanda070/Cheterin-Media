import { and, inArray, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { threads } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

export const dynamic = "force-dynamic";

/** Admin bulk actions for Чредс. */
export async function POST(req: Request) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.canModerate) {
    return NextResponse.json({ error: "Только для модераторов" }, { status: 403 });
  }

  const limited = await enforceWriteLimit(req, "threads:bulk", WRITE_LIMIT.threadsBulk, user.id);
  if (limited) return limited;

  let body: { publicIds?: unknown; action?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Некорректный JSON" }, { status: 400 });
  }

  const publicIds = Array.isArray(body.publicIds)
    ? body.publicIds.map((x) => String(x)).filter(Boolean)
    : [];
  const action = String(body.action || "");
  if (!publicIds.length) {
    return NextResponse.json({ error: "Пустой список" }, { status: 400 });
  }
  if (!["delete", "hide", "publish", "pin", "unpin"].includes(action)) {
    return NextResponse.json({ error: "Неизвестное действие" }, { status: 400 });
  }

  const db = getDb();
  const ids = inArray(threads.publicId, publicIds);
  // publish / hide / pin / unpin must not resurrect soft-deleted rows.
  const notDeleted = and(ids, sql`${threads.status} != 'deleted'`);

  if (action === "delete") {
    db.update(threads)
      .set({ status: "deleted" })
      .where(ids)
      .run();
  } else if (action === "hide") {
    db.update(threads)
      .set({ status: "hidden" })
      .where(notDeleted)
      .run();
  } else if (action === "publish") {
    db.update(threads)
      .set({ status: "published" })
      .where(notDeleted)
      .run();
  } else if (action === "pin") {
    db.update(threads)
      .set({ pinned: true })
      .where(notDeleted)
      .run();
  } else if (action === "unpin") {
    db.update(threads)
      .set({ pinned: false })
      .where(notDeleted)
      .run();
  }

  return NextResponse.json({ ok: true, count: publicIds.length, action });
}

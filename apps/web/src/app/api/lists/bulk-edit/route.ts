import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { recordListActivity } from "@/lib/lists/activity";
import {
  syncListEntryToShikimori,
  removeListEntryFromShikimori,
} from "@/lib/shikimori/lists-sync";
import { parseJsonBody, listBulkEditBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Mass list edit (C8): move many rows to another status, or delete them.
 * Selection mirrors notify-bulk — either explicit shikimoriIds or all in fromStatus.
 */
export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, listBulkEditBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const db = getDb();
  const rows = body.shikimoriIds?.length
    ? db
        .select()
        .from(userLists)
        .where(
          and(
            eq(userLists.userId, user.id),
            inArray(userLists.shikimoriId, body.shikimoriIds),
          ),
        )
        .all()
    : db
        .select()
        .from(userLists)
        .where(
          and(eq(userLists.userId, user.id), eq(userLists.status, body.fromStatus!)),
        )
        .all();

  if (!rows.length) {
    return NextResponse.json({ ok: true, updated: 0, deleted: 0 });
  }

  const now = new Date();

  if (body.action === "delete") {
    const ids = rows.map((r) => r.shikimoriId);
    const result = db
      .delete(userLists)
      .where(and(eq(userLists.userId, user.id), inArray(userLists.shikimoriId, ids)))
      .run();
    for (const row of rows) {
      void removeListEntryFromShikimori(user.id, row.shikimoriId).catch(() => undefined);
    }
    return NextResponse.json({ ok: true, updated: 0, deleted: result.changes });
  }

  const toStatus = body.toStatus!;
  const toMove = rows.filter((r) => r.status !== toStatus);
  if (!toMove.length) {
    return NextResponse.json({ ok: true, updated: 0, deleted: 0 });
  }

  const ids = toMove.map((r) => r.shikimoriId);
  const result = db
    .update(userLists)
    .set({ status: toStatus, updatedAt: now })
    .where(and(eq(userLists.userId, user.id), inArray(userLists.shikimoriId, ids)))
    .run();

  for (const row of toMove) {
    recordListActivity({
      userId: user.id,
      action: toStatus === "completed" ? "finished" : "status",
      status: toStatus,
      shikimoriId: row.shikimoriId,
      slug: row.slug,
      title: row.title,
      poster: row.poster,
    });
    void syncListEntryToShikimori(user.id, {
      shikimoriId: row.shikimoriId,
      status: toStatus,
      score: row.score,
      episodesWatched: row.episodesWatched,
    }).catch(() => undefined);
  }

  return NextResponse.json({ ok: true, updated: result.changes, deleted: 0 });
}

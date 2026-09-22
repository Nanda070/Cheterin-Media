import { and, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { DEFAULT_LIST_STATUS_SET } from "@/lib/lists/defaults";
import { parseJsonBody, listNotifyBulkBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/**
 * Bulk toggle episodeNotifications for many list rows (or all in a status).
 * Deepens per-title prefs (C7) without full mass list status edit (C8).
 */
export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, listNotifyBulkBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const db = getDb();
  const now = new Date();
  const enabled = body.episodeNotifications;

  if (body.shikimoriIds?.length) {
    const result = db
      .update(userLists)
      .set({ episodeNotifications: enabled, updatedAt: now })
      .where(
        and(
          eq(userLists.userId, user.id),
          inArray(userLists.shikimoriId, body.shikimoriIds),
        ),
      )
      .run();
    return NextResponse.json({ ok: true, updated: result.changes });
  }

  const status = body.status!;
  if (!DEFAULT_LIST_STATUS_SET.has(status)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const result = db
    .update(userLists)
    .set({ episodeNotifications: enabled, updatedAt: now })
    .where(and(eq(userLists.userId, user.id), eq(userLists.status, status)))
    .run();
  return NextResponse.json({ ok: true, updated: result.changes });
}

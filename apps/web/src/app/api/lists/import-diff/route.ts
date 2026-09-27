import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listImportUnmatched, userLists } from "@/lib/db/schema";
import {
  listImportSnapshotsForUser,
  listPendingUnmatched,
  rollbackListImport,
} from "@/lib/lists/import-snapshot";
import { listImportDiffPostBodySchema, parseJsonBody } from "@/lib/validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const snapshots = listImportSnapshotsForUser(user.id).map((s) => ({
    id: s.id,
    source: s.source,
    label: s.label,
    createdAt: s.createdAt.toISOString(),
  }));
  const unmatched = listPendingUnmatched(user.id).map((u) => ({
    id: u.id,
    source: u.source,
    rawTitle: u.rawTitle,
    status: u.status,
    score: u.score,
    createdAt: u.createdAt.toISOString(),
  }));

  return NextResponse.json({ snapshots, unmatched });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, listImportDiffPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  if (body.action === "rollback") {
    const snapshotId = body.snapshotId.trim();
    try {
      const result = rollbackListImport(user.id, snapshotId);
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "rollback_failed";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  if (body.action === "match") {
    const unmatchedId = body.unmatchedId.trim();
    const shikimoriId = body.shikimoriId;
    const slug = body.slug.trim();
    const title = body.title.trim();

    const db = getDb();
    const row = db
      .select()
      .from(listImportUnmatched)
      .where(
        and(eq(listImportUnmatched.id, unmatchedId), eq(listImportUnmatched.userId, user.id)),
      )
      .get();
    if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const now = new Date();
    const status = body.status || row.status || "planned";
    const score = body.score ?? row.score ?? null;

    const existing = db
      .select()
      .from(userLists)
      .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, shikimoriId)))
      .get();

    if (existing) {
      db.update(userLists)
        .set({
          status,
          score: score != null && score > 0 ? score : existing.score,
          title,
          poster: body.poster ?? existing.poster,
          slug,
          updatedAt: now,
        })
        .where(eq(userLists.id, existing.id))
        .run();
    } else {
      db.insert(userLists)
        .values({
          id: crypto.randomUUID(),
          userId: user.id,
          shikimoriId,
          slug,
          title,
          poster: body.poster ?? null,
          status,
          score: score != null && score > 0 ? score : null,
          episodesWatched: 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    db.update(listImportUnmatched)
      .set({
        matchState: "matched",
        matchedShikimoriId: shikimoriId,
        matchedSlug: slug,
        updatedAt: now,
      })
      .where(eq(listImportUnmatched.id, unmatchedId))
      .run();

    return NextResponse.json({ ok: true });
  }

  if (body.action === "dismiss") {
    const unmatchedId = body.unmatchedId.trim();
    getDb()
      .update(listImportUnmatched)
      .set({ matchState: "dismissed", updatedAt: new Date() })
      .where(
        and(eq(listImportUnmatched.id, unmatchedId), eq(listImportUnmatched.userId, user.id)),
      )
      .run();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "bad_request" }, { status: 400 });
}

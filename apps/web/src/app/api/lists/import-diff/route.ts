import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { listImportUnmatched, userLists } from "@/lib/db/schema";
import {
  listImportSnapshotsForUser,
  listPendingUnmatched,
  rollbackListImport,
} from "@/lib/lists/import-snapshot";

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
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: {
    action?: string;
    snapshotId?: string;
    unmatchedId?: string;
    shikimoriId?: number;
    slug?: string;
    title?: string;
    poster?: string | null;
    status?: string;
    score?: number | null;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const action = (body.action || "").trim();

  if (action === "rollback") {
    const snapshotId = (body.snapshotId || "").trim();
    if (!snapshotId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    try {
      const result = rollbackListImport(user.id, snapshotId);
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      const message = err instanceof Error ? err.message : "rollback_failed";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  }

  if (action === "match") {
    const unmatchedId = (body.unmatchedId || "").trim();
    const shikimoriId = Number(body.shikimoriId);
    const slug = (body.slug || "").trim();
    const title = (body.title || "").trim();
    if (!unmatchedId || !Number.isFinite(shikimoriId) || shikimoriId <= 0 || !slug || !title) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }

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

  if (action === "dismiss") {
    const unmatchedId = (body.unmatchedId || "").trim();
    if (!unmatchedId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    getDb()
      .update(listImportUnmatched)
      .set({ matchState: "dismissed", updatedAt: new Date() })
      .where(
        and(eq(listImportUnmatched.id, unmatchedId), eq(listImportUnmatched.userId, user.id)),
      )
      .run();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "bad_action" }, { status: 400 });
}

import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { syncListEntryToShikimori, removeListEntryFromShikimori } from "@/lib/shikimori/lists-sync";
import { DEFAULT_LIST_STATUS_SET } from "@/lib/lists/defaults";
import { recordListActivity } from "@/lib/lists/activity";
import {
  isListNotifyOnlyToggle,
  listPostBodySchema,
  parseJsonBody,
  parseSearchParams,
  shikimoriIdQuerySchema,
} from "@/lib/validation";

const STATUSES = DEFAULT_LIST_STATUS_SET

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const status = new URL(req.url).searchParams.get("status");
  const db = getDb();
  const items = (
    status && STATUSES.has(status)
      ? db
          .select()
          .from(userLists)
          .where(and(eq(userLists.userId, user.id), eq(userLists.status, status)))
          .orderBy(desc(userLists.updatedAt))
          .all()
      : db
          .select()
          .from(userLists)
          .where(eq(userLists.userId, user.id))
          .orderBy(desc(userLists.updatedAt))
          .all()
  );
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, listPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(userLists)
    .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, body.shikimoriId)))
    .get();

  // Toggle-only update for per-title notification preference.
  if (isListNotifyOnlyToggle(body)) {
    if (!existing) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    db.update(userLists)
      .set({
        episodeNotifications: Boolean(body.episodeNotifications),
        updatedAt: now,
      })
      .where(eq(userLists.id, existing.id))
      .run();
    return NextResponse.json({ ok: true });
  }

  // Schema guarantees status/slug/title on non-notify paths.
  const status = body.status!;
  const slug = body.slug!;
  const title = body.title!;

  if (existing) {
    const prevStatus = existing.status;
    db.update(userLists)
      .set({
        status,
        score: body.score ?? existing.score,
        episodesWatched: body.episodesWatched ?? existing.episodesWatched,
        title,
        slug,
        poster: body.poster || existing.poster,
        episodeNotifications:
          body.episodeNotifications !== undefined
            ? Boolean(body.episodeNotifications)
            : existing.episodeNotifications,
        updatedAt: now,
      })
      .where(eq(userLists.id, existing.id))
      .run();
    if (prevStatus !== status) {
      recordListActivity({
        userId: user.id,
        action: status === "completed" ? "finished" : "status",
        status,
        shikimoriId: body.shikimoriId,
        slug,
        title,
        poster: body.poster || existing.poster,
      });
    }
  } else {
    db.insert(userLists)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        shikimoriId: body.shikimoriId,
        slug,
        title,
        poster: body.poster || null,
        status,
        score: body.score ?? null,
        episodesWatched: body.episodesWatched || 0,
        episodeNotifications: body.episodeNotifications !== false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    recordListActivity({
      userId: user.id,
      action: "added",
      status,
      shikimoriId: body.shikimoriId,
      slug,
      title,
      poster: body.poster || null,
    });
  }

  void syncListEntryToShikimori(user.id, {
    shikimoriId: body.shikimoriId,
    status,
    score: body.score,
    episodesWatched: body.episodesWatched,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const q = parseSearchParams(req.url, shikimoriIdQuerySchema);
  if (!q.ok) return q.response;
  const { shikimoriId } = q.data;

  getDb()
    .delete(userLists)
    .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, shikimoriId)))
    .run();
  void removeListEntryFromShikimori(user.id, shikimoriId).catch(() => undefined);
  return NextResponse.json({ ok: true });
}

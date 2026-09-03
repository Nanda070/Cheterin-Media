import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import { syncListEntryToShikimori, removeListEntryFromShikimori } from "@/lib/shikimori/lists-sync";
import { DEFAULT_LIST_STATUS_SET } from "@/lib/lists/defaults";
import { recordListActivity } from "@/lib/lists/activity";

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
          .all()
      : db.select().from(userLists).where(eq(userLists.userId, user.id)).all()
  ).sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as {
    shikimoriId: number;
    slug?: string;
    title?: string;
    poster?: string | null;
    status?: string;
    score?: number | null;
    episodesWatched?: number;
    episodeNotifications?: boolean;
  };

  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(userLists)
    .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, body.shikimoriId)))
    .get();

  // Toggle-only update for per-title notification preference.
  if (
    existing &&
    body.episodeNotifications !== undefined &&
    body.status === undefined &&
    !body.slug &&
    !body.title
  ) {
    db.update(userLists)
      .set({
        episodeNotifications: Boolean(body.episodeNotifications),
        updatedAt: now,
      })
      .where(eq(userLists.id, existing.id))
      .run();
    return NextResponse.json({ ok: true });
  }

  if (!body.shikimoriId || !body.slug || !body.title || !body.status || !STATUSES.has(body.status)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  if (existing) {
    const prevStatus = existing.status;
    db.update(userLists)
      .set({
        status: body.status,
        score: body.score ?? existing.score,
        episodesWatched: body.episodesWatched ?? existing.episodesWatched,
        title: body.title,
        slug: body.slug,
        poster: body.poster || existing.poster,
        episodeNotifications:
          body.episodeNotifications !== undefined
            ? Boolean(body.episodeNotifications)
            : existing.episodeNotifications,
        updatedAt: now,
      })
      .where(eq(userLists.id, existing.id))
      .run();
    if (prevStatus !== body.status) {
      recordListActivity({
        userId: user.id,
        action: body.status === "completed" ? "finished" : "status",
        status: body.status,
        shikimoriId: body.shikimoriId,
        slug: body.slug,
        title: body.title,
        poster: body.poster || existing.poster,
      });
    }
  } else {
    db.insert(userLists)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        shikimoriId: body.shikimoriId,
        slug: body.slug,
        title: body.title,
        poster: body.poster || null,
        status: body.status,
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
      status: body.status,
      shikimoriId: body.shikimoriId,
      slug: body.slug,
      title: body.title,
      poster: body.poster || null,
    });
  }

  void syncListEntryToShikimori(user.id, {
    shikimoriId: body.shikimoriId,
    status: body.status,
    score: body.score,
    episodesWatched: body.episodesWatched,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const shikimoriId = Number(new URL(req.url).searchParams.get("shikimoriId"));
  if (!shikimoriId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  getDb()
    .delete(userLists)
    .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, shikimoriId)))
    .run();
  void removeListEntryFromShikimori(user.id, shikimoriId).catch(() => undefined);
  return NextResponse.json({ ok: true });
}

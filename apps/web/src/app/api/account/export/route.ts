import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  comments,
  episodeProgress,
  notifications,
  userLists,
} from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const db = getDb();
  const progress = db
    .select()
    .from(episodeProgress)
    .where(eq(episodeProgress.userId, user.id))
    .all();
  const lists = db.select().from(userLists).where(eq(userLists.userId, user.id)).all();
  const myComments = db.select().from(comments).where(eq(comments.userId, user.id)).all();
  const notifs = db
    .select()
    .from(notifications)
    .where(eq(notifications.userId, user.id))
    .all();

  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    user: {
      id: user.id,
      username: user.username,
      email: user.email,
      createdAt: user.createdAt,
    },
    progress: progress.map((p) => ({
      shikimoriId: p.shikimoriId,
      slug: p.slug,
      title: p.title,
      episode: p.episode,
      seconds: p.seconds,
      updatedAt: p.updatedAt,
    })),
    lists: lists.map((l) => ({
      shikimoriId: l.shikimoriId,
      slug: l.slug,
      title: l.title,
      status: l.status,
      score: l.score,
      episodesWatched: l.episodesWatched,
    })),
    comments: myComments.map((c) => ({
      shikimoriId: c.shikimoriId,
      episode: c.episode,
      body: c.body,
      createdAt: c.createdAt,
    })),
    notifications: notifs.map((n) => ({
      type: n.type,
      title: n.title,
      body: n.body,
      href: n.href,
      createdAt: n.createdAt,
      readAt: n.readAt,
    })),
  });
}

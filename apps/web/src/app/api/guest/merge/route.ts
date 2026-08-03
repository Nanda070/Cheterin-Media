import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists } from "@/lib/db/schema";

type GuestProgress = {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string;
  episode: number;
  seconds?: number;
};

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as { progress?: GuestProgress[] };
  const progress = body.progress || [];
  const db = getDb();
  const now = new Date();
  let merged = 0;

  for (const item of progress) {
    if (!item.shikimoriId || !item.slug || !item.title || !item.episode) continue;

    const existingProgress = db
      .select()
      .from(episodeProgress)
      .where(
        and(
          eq(episodeProgress.userId, user.id),
          eq(episodeProgress.shikimoriId, item.shikimoriId),
        ),
      )
      .get();

    if (existingProgress) {
      db.update(episodeProgress)
        .set({
          episode: item.episode,
          seconds: item.seconds || 0,
          slug: item.slug,
          title: item.title,
          poster: item.poster || existingProgress.poster,
          updatedAt: now,
        })
        .where(eq(episodeProgress.id, existingProgress.id))
        .run();
    } else {
      db.insert(episodeProgress)
        .values({
          id: crypto.randomUUID(),
          userId: user.id,
          shikimoriId: item.shikimoriId,
          slug: item.slug,
          title: item.title,
          poster: item.poster || null,
          episode: item.episode,
          seconds: item.seconds || 0,
          updatedAt: now,
        })
        .run();
    }

    const existingList = db
      .select()
      .from(userLists)
      .where(and(eq(userLists.userId, user.id), eq(userLists.shikimoriId, item.shikimoriId)))
      .get();

    if (!existingList) {
      db.insert(userLists)
        .values({
          id: crypto.randomUUID(),
          userId: user.id,
          shikimoriId: item.shikimoriId,
          slug: item.slug,
          title: item.title,
          poster: item.poster || null,
          status: "watching",
          score: null,
          episodesWatched: item.episode,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }

    merged += 1;
  }

  return NextResponse.json({ ok: true, merged });
}

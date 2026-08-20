import { eq, and } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { episodeProgress } from "@/lib/db/schema";
import {
  isMeaningfulWatchProgress,
  recordWatchStreak,
} from "@/lib/streaks/record";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ items: [] });

  const sidRaw = new URL(req.url).searchParams.get("shikimoriId");
  const sid = sidRaw != null && sidRaw !== "" ? Number(sidRaw) : null;
  const filterByAnime =
    sid != null && Number.isFinite(sid)
      ? and(
          eq(episodeProgress.userId, user.id),
          eq(episodeProgress.shikimoriId, sid),
        )
      : eq(episodeProgress.userId, user.id);

  const items = getDb()
    .select()
    .from(episodeProgress)
    .where(filterByAnime)
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ ok: true, guest: true });

  const body = (await req.json()) as {
    shikimoriId: number;
    slug: string;
    title: string;
    poster?: string | null;
    episode: number;
    seconds?: number;
  };

  if (!body.shikimoriId || !body.slug || !body.title || !body.episode) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(episodeProgress)
    .where(
      and(
        eq(episodeProgress.userId, user.id),
        eq(episodeProgress.shikimoriId, body.shikimoriId),
      ),
    )
    .get();

  const seconds = body.seconds ?? existing?.seconds ?? 0;
  const episodeAdvanced = !existing || body.episode > existing.episode;

  if (existing) {
    db.update(episodeProgress)
      .set({
        slug: body.slug,
        title: body.title,
        poster: body.poster || existing.poster,
        episode: body.episode,
        seconds: body.seconds ?? existing.seconds,
        updatedAt: now,
      })
      .where(eq(episodeProgress.id, existing.id))
      .run();
  } else {
    db.insert(episodeProgress)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        shikimoriId: body.shikimoriId,
        slug: body.slug,
        title: body.title,
        poster: body.poster || null,
        episode: body.episode,
        seconds: body.seconds || 0,
        updatedAt: now,
      })
      .run();
  }

  if (isMeaningfulWatchProgress({ seconds, episodeAdvanced })) {
    recordWatchStreak(user.id);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const shikimoriId = Number(new URL(req.url).searchParams.get("shikimoriId"));
  if (!shikimoriId || !Number.isFinite(shikimoriId)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  getDb()
    .delete(episodeProgress)
    .where(
      and(
        eq(episodeProgress.userId, user.id),
        eq(episodeProgress.shikimoriId, shikimoriId),
      ),
    )
    .run();

  return NextResponse.json({ ok: true });
}

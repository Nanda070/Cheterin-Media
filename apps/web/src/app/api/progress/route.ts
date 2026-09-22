import { eq, and } from "drizzle-orm";
import { NextResponse } from "next/server";
import {
  getCurrentUser,
  getMutableUserOrGuest,
  requireMutableUser,
} from "@/lib/auth/session";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists, users } from "@/lib/db/schema";
import { bumpSeasonPassXp } from "@/lib/season-pass";
import {
  isMeaningfulWatchProgress,
  recordWatchStreak,
} from "@/lib/streaks/record";

function isOngoingAnime(shikimoriId: number, slug: string): boolean {
  const snap = readCatalogSnapshot();
  for (const card of snap?.results || []) {
    const sid = Number((card as { shikimori_id?: number }).shikimori_id || card.id);
    const cardSlug = String(card.slug || "").toLowerCase();
    if (
      (Number.isFinite(sid) && sid === shikimoriId) ||
      (cardSlug && cardSlug === slug.toLowerCase())
    ) {
      return Boolean(card.is_ongoing);
    }
  }
  return false;
}

async function maybeAutoWatch(userId: string, body: {
  shikimoriId: number;
  slug: string;
  title: string;
  poster?: string | null;
  seconds: number;
}) {
  const row = getDb()
    .select({ autoWatchMinutes: users.autoWatchMinutes })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  const mins = row?.autoWatchMinutes;
  if (!mins || mins <= 0) return;
  if (body.seconds < mins * 60) return;

  const db = getDb();
  const existing = db
    .select()
    .from(userLists)
    .where(and(eq(userLists.userId, userId), eq(userLists.shikimoriId, body.shikimoriId)))
    .get();
  if (existing?.status === "watching") return;

  const now = new Date();
  if (existing) {
    db.update(userLists)
      .set({ status: "watching", updatedAt: now })
      .where(eq(userLists.id, existing.id))
      .run();
  } else {
    db.insert(userLists)
      .values({
        id: crypto.randomUUID(),
        userId,
        shikimoriId: body.shikimoriId,
        slug: body.slug,
        title: body.title,
        poster: body.poster || null,
        status: "watching",
        episodesWatched: 0,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
}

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

  const listRows = getDb()
    .select({ shikimoriId: userLists.shikimoriId, status: userLists.status })
    .from(userLists)
    .where(eq(userLists.userId, user.id))
    .all();
  const statusById = new Map(listRows.map((r) => [r.shikimoriId, r.status]));

  return NextResponse.json({
    items: items.map((row) => ({
      ...row,
      listStatus: statusById.get(row.shikimoriId) ?? null,
    })),
  });
}

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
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

  if (isOngoingAnime(body.shikimoriId, body.slug)) {
    bumpSeasonPassXp(user.id);
  }

  void maybeAutoWatch(user.id, {
    shikimoriId: body.shikimoriId,
    slug: body.slug,
    title: body.title,
    poster: body.poster,
    seconds,
  }).catch(() => undefined);

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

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

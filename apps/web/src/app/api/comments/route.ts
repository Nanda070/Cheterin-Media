import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { comments, users } from "@/lib/db/schema";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const shikimoriId = Number(params.get("shikimoriId"));
  if (!shikimoriId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const me = await getCurrentUser();
  const episodeRaw = params.get("episode");
  const hasEpisodeFilter = episodeRaw != null && episodeRaw !== "";
  const episode = hasEpisodeFilter ? Number(episodeRaw) : null;
  if (hasEpisodeFilter && !Number.isFinite(episode)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const where = hasEpisodeFilter
    ? and(eq(comments.shikimoriId, shikimoriId), eq(comments.episode, episode!))
    : and(eq(comments.shikimoriId, shikimoriId), isNull(comments.episode));

  const rows = getDb()
    .select({
      id: comments.id,
      body: comments.body,
      episode: comments.episode,
      timestampSeconds: comments.timestampSeconds,
      slug: comments.slug,
      isSpoiler: comments.isSpoiler,
      createdAt: comments.createdAt,
      username: users.username,
      displayName: users.displayName,
      userId: comments.userId,
      shadowBanned: users.commentsShadowBanned,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .where(where)
    .orderBy(desc(comments.createdAt))
    .all();

  const items = rows
    .filter((r) => {
      if (!r.shadowBanned) return true;
      if (me && (me.id === r.userId || me.canModerate)) return true;
      return false;
    })
    .map(({ shadowBanned: _s, userId: _u, ...rest }) => ({
      ...rest,
      isSpoiler: Boolean(rest.isSpoiler),
    }));

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as {
    shikimoriId: number;
    body: string;
    episode?: number | null;
    timestampSeconds?: number | null;
    slug?: string | null;
    isSpoiler?: boolean;
  };
  const text = (body.body || "").trim();
  if (!body.shikimoriId || text.length < 2 || text.length > 2000) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const episode =
    body.episode != null && Number.isFinite(body.episode) ? body.episode : null;
  const timestampSeconds =
    body.timestampSeconds != null && Number.isFinite(body.timestampSeconds)
      ? body.timestampSeconds
      : null;
  const slug = body.slug?.trim() || null;

  getDb()
    .insert(comments)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      shikimoriId: body.shikimoriId,
      body: text,
      episode,
      timestampSeconds,
      slug,
      isSpoiler: Boolean(body.isSpoiler),
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as { id?: string };
  const id = (body.id || "").trim();
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const row = db.select().from(comments).where(eq(comments.id, id)).get();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (row.userId !== user.id && !user.canModerate) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  db.delete(comments).where(eq(comments.id, id)).run();
  return NextResponse.json({ ok: true });
}

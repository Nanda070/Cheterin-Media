import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { comments, users } from "@/lib/db/schema";
import {
  commentDeleteBodySchema,
  commentPostBodySchema,
  parseJsonBody,
} from "@/lib/validation";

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
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, commentPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  getDb()
    .insert(comments)
    .values({
      id: crypto.randomUUID(),
      userId: user.id,
      shikimoriId: body.shikimoriId,
      body: body.body,
      episode: body.episode ?? null,
      timestampSeconds: body.timestampSeconds ?? null,
      slug: body.slug || null,
      isSpoiler: Boolean(body.isSpoiler),
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, commentDeleteBodySchema);
  if (!parsed.ok) return parsed.response;
  const { id } = parsed.data;

  const db = getDb();
  const row = db.select().from(comments).where(eq(comments.id, id)).get();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (row.userId !== user.id && !user.canModerate) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  db.delete(comments).where(eq(comments.id, id)).run();
  return NextResponse.json({ ok: true });
}

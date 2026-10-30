import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { notifyCommentSocial } from "@/lib/comments/notify";
import { getDb } from "@/lib/db";
import { comments, users } from "@/lib/db/schema";
import { valqauymView } from "@/lib/valqauym/membership";
import { canUseValqauymPanel } from "@/lib/valqauym/panel";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";
import {
  commentDeleteBodySchema,
  commentGetQuerySchema,
  commentPostBodySchema,
  parseJsonBody,
  parseSearchParams,
} from "@/lib/validation";

export async function GET(req: Request) {
  const q = parseSearchParams(req.url, commentGetQuerySchema);
  if (!q.ok) return q.response;
  const { shikimoriId, episode } = q.data;
  const hasEpisodeFilter = episode != null;

  const me = await getCurrentUser();

  const where = hasEpisodeFilter
    ? and(eq(comments.shikimoriId, shikimoriId), eq(comments.episode, episode))
    : and(eq(comments.shikimoriId, shikimoriId), isNull(comments.episode));

  const rows = getDb()
    .select({
      id: comments.id,
      body: comments.body,
      episode: comments.episode,
      timestampSeconds: comments.timestampSeconds,
      slug: comments.slug,
      isSpoiler: comments.isSpoiler,
      quoteOfId: comments.quoteOfId,
      createdAt: comments.createdAt,
      username: users.username,
      displayName: users.displayName,
      userId: comments.userId,
      shadowBanned: users.commentsShadowBanned,
      heldAt: comments.heldAt,
      authorDiscordId: users.discordId,
      authorVqMember: users.valqauymMember,
    })
    .from(comments)
    .innerJoin(users, eq(comments.userId, users.id))
    .where(where)
    .orderBy(desc(comments.createdAt))
    .all();

  const visible = rows.filter((r) => {
    if (!r.shadowBanned && !r.heldAt) return true;
    if (me && (me.id === r.userId || me.canModerate)) return true;
    return false;
  });

  const quoteIds = [
    ...new Set(
      visible
        .map((r) => r.quoteOfId)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  const quoteMap = new Map<
    string,
    { id: string; username: string; body: string; isSpoiler: boolean }
  >();

  if (quoteIds.length) {
    const quoted = getDb()
      .select({
        id: comments.id,
        body: comments.body,
        isSpoiler: comments.isSpoiler,
        username: users.username,
        userId: comments.userId,
        shadowBanned: users.commentsShadowBanned,
        heldAt: comments.heldAt,
      })
      .from(comments)
      .innerJoin(users, eq(comments.userId, users.id))
      .where(inArray(comments.id, quoteIds))
      .all();

    for (const qRow of quoted) {
      if (qRow.shadowBanned || qRow.heldAt) {
        const allow =
          me && (me.id === qRow.userId || me.canModerate);
        if (!allow) continue;
      }
      quoteMap.set(qRow.id, {
        id: qRow.id,
        username: qRow.username,
        body: qRow.body,
        isSpoiler: Boolean(qRow.isSpoiler),
      });
    }
  }

  // Hold button hint: only for panel users, only on Val Qauym members' visible comments.
  const vqAccess = canUseValqauymPanel(me);
  const items = visible.map(({ shadowBanned, heldAt, userId, quoteOfId, authorDiscordId, authorVqMember, ...rest }) => {
    void shadowBanned;
    const vqHoldable =
      vqAccess &&
      !heldAt &&
      valqauymView({ valqauymMember: authorVqMember, valqauymAdmin: false, discordId: authorDiscordId })
        .member;
    void userId;
    return {
      ...rest,
      isSpoiler: Boolean(rest.isSpoiler),
      quoteOfId: quoteOfId || null,
      quote: quoteOfId ? quoteMap.get(quoteOfId) || null : null,
      ...(vqHoldable ? { vqHoldable: true } : {}),
    };
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "comments:post", WRITE_LIMIT.comments, user.id);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, commentPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const db = getDb();
  const quoteOfId: string | null = body.quoteOfId ?? null;
  let quoteOfUserId: string | null = null;
  let quotePreview: string | null = null;

  if (quoteOfId) {
    const quoted = db
      .select({
        id: comments.id,
        userId: comments.userId,
        body: comments.body,
        shikimoriId: comments.shikimoriId,
        episode: comments.episode,
      })
      .from(comments)
      .where(eq(comments.id, quoteOfId))
      .get();

    if (!quoted) {
      return NextResponse.json({ error: "quote_not_found" }, { status: 400 });
    }
    if (quoted.shikimoriId !== body.shikimoriId) {
      return NextResponse.json({ error: "quote_mismatch" }, { status: 400 });
    }
    const wantEpisode = body.episode ?? null;
    const gotEpisode = quoted.episode ?? null;
    if (wantEpisode !== gotEpisode) {
      return NextResponse.json({ error: "quote_mismatch" }, { status: 400 });
    }
    quoteOfUserId = quoted.userId;
    quotePreview = quoted.body;
  }

  const id = crypto.randomUUID();
  db.insert(comments)
    .values({
      id,
      userId: user.id,
      shikimoriId: body.shikimoriId,
      body: body.body,
      episode: body.episode ?? null,
      timestampSeconds: body.timestampSeconds ?? null,
      slug: body.slug || null,
      isSpoiler: Boolean(body.isSpoiler),
      quoteOfId,
      createdAt: new Date(),
    })
    .run();

  notifyCommentSocial({
    commentId: id,
    authorId: user.id,
    authorUsername: user.username,
    body: body.body,
    episode: body.episode ?? null,
    slug: body.slug || null,
    quoteOfUserId,
    quotePreview,
  });

  return NextResponse.json({ ok: true, id });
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

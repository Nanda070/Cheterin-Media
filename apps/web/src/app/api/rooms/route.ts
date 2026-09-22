import { and, asc, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { recordPartyHistory } from "@/lib/party/history";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, roomQueue, roomReactions, rooms } from "@/lib/db/schema";
import { normalizeRoomNickname } from "@/lib/room/mute";

function makeCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

type RoomRow = typeof rooms.$inferSelect;

/** Host = session user matches hostId, or guest claim matches hostName when no hostId. */
function isRoomHost(
  room: RoomRow,
  user: { id: string } | null,
  claimHostName?: string | null,
): boolean {
  if (room.hostId) {
    return Boolean(user?.id && user.id === room.hostId);
  }
  const claim = (claimHostName || "").trim();
  return Boolean(claim && claim === room.hostName);
}

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const body = (await req.json()) as {
    slug: string;
    title: string;
    shikimoriId: number;
    episode?: number;
    hostName?: string;
  };

  if (!body.slug || !body.title || !body.shikimoriId) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const hostName = user?.username || body.hostName?.trim() || "Гость";
  const now = new Date();
  const code = makeCode();
  const id = crypto.randomUUID();

  getDb()
    .insert(rooms)
    .values({
      id,
      code,
      hostId: user?.id || null,
      hostName,
      slug: body.slug,
      title: body.title,
      shikimoriId: body.shikimoriId,
      episode: body.episode || 1,
      playing: false,
      currentTime: 0,
      syncRevision: 0,
      cinemaMode: false,
      silentChat: false,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return NextResponse.json({
    ok: true,
    code,
    id,
    hostName,
    hostId: user?.id || null,
  });
}

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.toUpperCase();
  if (!code) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const user = await getCurrentUser();
  const messages = db
    .select()
    .from(roomMessages)
    .where(eq(roomMessages.roomId, room.id))
    .all()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
    .slice(-80);

  const mutes = db
    .select({ nickname: roomMutes.nickname })
    .from(roomMutes)
    .where(eq(roomMutes.roomId, room.id))
    .all()
    .map((m) => m.nickname);

  const queue = db
    .select()
    .from(roomQueue)
    .where(eq(roomQueue.roomId, room.id))
    .orderBy(asc(roomQueue.position))
    .all();

  const since = new Date(Date.now() - 30_000);
  const reactions = db
    .select()
    .from(roomReactions)
    .where(and(eq(roomReactions.roomId, room.id), gt(roomReactions.createdAt, since)))
    .all()
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  const isHost = isRoomHost(room, user, null);
  const canModerate = Boolean(user && (user.isAdmin || isHost));

  if (user) {
    recordPartyHistory({
      userId: user.id,
      kind: "room",
      ref: room.code,
      title: room.title,
      slug: room.slug,
      isPublic: !room.isClub || room.clubListed,
    });
  }

  return NextResponse.json({
    room,
    messages,
    mutes,
    queue,
    reactions,
    canModerate,
    isHost,
    meUsername: user?.username ?? null,
  });
}

export async function PATCH(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const body = (await req.json()) as {
    code: string;
    action?: string;
    playing?: boolean;
    currentTime?: number;
    episode?: number;
    message?: string;
    sender?: string;
    hostName?: string;
    slug?: string;
    title?: string;
    shikimoriId?: number;
    queueId?: string;
    position?: number;
    emoji?: string;
    cinemaMode?: boolean;
  };

  const code = (body.code || "").toUpperCase();
  if (!code) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const now = new Date();
  const action = (body.action || "").trim();

  if (action === "cinema") {
    const host = isRoomHost(room, user, body.hostName || body.sender);
    if (!host) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const cinemaMode = Boolean(body.cinemaMode);
    db.update(rooms)
      .set({
        cinemaMode,
        syncRevision: room.syncRevision + 1,
        updatedAt: now,
      })
      .where(eq(rooms.id, room.id))
      .run();
    return NextResponse.json({
      ok: true,
      cinemaMode,
      syncRevision: room.syncRevision + 1,
    });
  }

  if (action === "silent") {
    const host = isRoomHost(room, user, body.hostName || body.sender);
    if (!host) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const silentChat = Boolean((body as { silentChat?: boolean }).silentChat);
    db.update(rooms)
      .set({
        silentChat,
        syncRevision: room.syncRevision + 1,
        updatedAt: now,
      })
      .where(eq(rooms.id, room.id))
      .run();
    return NextResponse.json({
      ok: true,
      silentChat,
      syncRevision: room.syncRevision + 1,
    });
  }

  if (action === "react") {
    const emoji = (body.emoji || "❤️").trim() || "❤️";
    const sender = user?.username || body.sender?.trim() || "Гость";
    db.insert(roomReactions)
      .values({
        id: crypto.randomUUID(),
        roomId: room.id,
        sender,
        emoji,
        createdAt: now,
      })
      .run();
    return NextResponse.json({ ok: true });
  }

  if (action === "queue_add") {
    if (!body.slug || !body.title || !body.shikimoriId) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    const last = db
      .select()
      .from(roomQueue)
      .where(eq(roomQueue.roomId, room.id))
      .orderBy(asc(roomQueue.position))
      .all()
      .at(-1);
    const position = (last?.position ?? -1) + 1;
    const queueId = crypto.randomUUID();
    db.insert(roomQueue)
      .values({
        id: queueId,
        roomId: room.id,
        slug: body.slug,
        title: body.title,
        shikimoriId: body.shikimoriId,
        episode: body.episode || 1,
        position,
        addedBy: user?.id || null,
        createdAt: now,
      })
      .run();
    return NextResponse.json({ ok: true, queueId });
  }

  if (action === "queue_remove") {
    const queueId = (body.queueId || "").trim();
    if (!queueId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    db.delete(roomQueue)
      .where(and(eq(roomQueue.roomId, room.id), eq(roomQueue.id, queueId)))
      .run();
    return NextResponse.json({ ok: true });
  }

  if (action === "queue_play") {
    const host = isRoomHost(room, user, body.hostName || body.sender);
    if (!host) return NextResponse.json({ error: "host_only" }, { status: 403 });

    const next = db
      .select()
      .from(roomQueue)
      .where(eq(roomQueue.roomId, room.id))
      .orderBy(asc(roomQueue.position))
      .all()[0];

    if (!next) return NextResponse.json({ error: "queue_empty" }, { status: 400 });

    db.update(rooms)
      .set({
        slug: next.slug,
        title: next.title,
        shikimoriId: next.shikimoriId,
        episode: next.episode,
        playing: true,
        currentTime: 0,
        syncRevision: room.syncRevision + 1,
        updatedAt: now,
      })
      .where(eq(rooms.id, room.id))
      .run();
    db.delete(roomQueue).where(eq(roomQueue.id, next.id)).run();

    return NextResponse.json({ ok: true, syncRevision: room.syncRevision + 1 });
  }

  const wantsPlayback =
    typeof body.playing === "boolean" || typeof body.currentTime === "number";
  const wantsEpisode = typeof body.episode === "number";

  if (wantsPlayback || wantsEpisode) {
    const host = isRoomHost(room, user, body.hostName || body.sender);
    if (!host) {
      if (!body.message?.trim()) {
        return NextResponse.json({ error: "host_only" }, { status: 403 });
      }
    } else {
      const syncRevision = room.syncRevision + 1;
      db.update(rooms)
        .set({
          playing: typeof body.playing === "boolean" ? body.playing : room.playing,
          currentTime:
            typeof body.currentTime === "number" ? body.currentTime : room.currentTime,
          episode: typeof body.episode === "number" ? body.episode : room.episode,
          syncRevision,
          updatedAt: now,
        })
        .where(eq(rooms.id, room.id))
        .run();
    }
  }

  if (body.message?.trim()) {
    if (room.silentChat) {
      return NextResponse.json(
        {
          error: "silent_chat",
          message: "Тихий режим: только реакции, чат выключен",
        },
        { status: 403 },
      );
    }
    const sender = user?.username || body.sender?.trim() || "Гость";
    const nickKey = normalizeRoomNickname(sender);
    const muted = db
      .select()
      .from(roomMutes)
      .where(and(eq(roomMutes.roomId, room.id), eq(roomMutes.nickname, nickKey)))
      .get();

    if (muted) {
      return NextResponse.json(
        { error: "muted", message: "Вы замьючены в этом чате" },
        { status: 403 },
      );
    }

    db.insert(roomMessages)
      .values({
        id: crypto.randomUUID(),
        roomId: room.id,
        sender,
        body: body.message.trim().slice(0, 500),
        createdAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true });
}

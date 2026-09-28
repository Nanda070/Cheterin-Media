import { and, asc, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { recordPartyHistory } from "@/lib/party/history";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, roomQueue, roomReactions, rooms } from "@/lib/db/schema";
import { makeRoomCode } from "@/lib/room/codes";
import {
  issueRoomMembership,
  memberTokenFromRequest,
  rateLimitRoomChat,
  roomClientIp,
  roomMemberCookieName,
  roomMemberCookieOptions,
  verifyRoomMemberToken,
} from "@/lib/room/membership";
import {
  mintRoomHostToken,
  roomHostCookieName,
  roomHostCookieOptions,
  verifyRoomHostToken,
} from "@/lib/room/host-token";
import { normalizeRoomNickname } from "@/lib/room/mute";
import {
  parseJsonBody,
  roomPatchBodySchema,
  roomPostCreateBodySchema,
} from "@/lib/validation";
import type {
  RoomPatchCinema,
  RoomPatchQueueAdd,
  RoomPatchQueueRemove,
  RoomPatchReact,
  RoomPatchSilent,
} from "@/lib/validation/rooms";

function allocateRoomCode() {
  const db = getDb();
  for (let i = 0; i < 8; i++) {
    const code = makeRoomCode(6);
    const clash = db.select().from(rooms).where(eq(rooms.code, code)).get();
    if (!clash) return code;
  }
  return makeRoomCode(8);
}

type RoomRow = typeof rooms.$inferSelect;

/** Public room payload — no host secrets (A3). */
function publicRoom(room: RoomRow) {
  return {
    id: room.id,
    code: room.code,
    hostId: room.hostId,
    hostName: room.hostName,
    slug: room.slug,
    title: room.title,
    shikimoriId: room.shikimoriId,
    episode: room.episode,
    playing: room.playing,
    currentTime: room.currentTime,
    syncRevision: room.syncRevision,
    cinemaMode: room.cinemaMode,
    lastViewerCount: room.lastViewerCount,
    killReason: room.killReason,
    isClub: room.isClub,
    clubFranchise: room.clubFranchise,
    clubSchedule: room.clubSchedule,
    clubListed: room.clubListed,
    visibility: room.visibility,
    rolesJson: room.rolesJson,
    silentChat: room.silentChat,
    updatedAt: room.updatedAt,
    createdAt: room.createdAt,
  };
}

async function readGuestHostToken(code: string): Promise<string | undefined> {
  const store = await cookies();
  return store.get(roomHostCookieName(code))?.value;
}

/**
 * Host = session user matches hostId, or valid HttpOnly guest host cookie (A2a).
 * Client hostName / sender never grants host.
 */
function isRoomHost(
  room: RoomRow,
  user: { id: string } | null,
  guestHostToken?: string | null,
): boolean {
  if (room.hostId) {
    return Boolean(user?.id && user.id === room.hostId);
  }
  return verifyRoomHostToken(guestHostToken, {
    roomId: room.id,
    code: room.code,
  });
}

function requireMembership(
  req: Request,
  room: RoomRow,
  bodyToken?: string | null,
) {
  const token = memberTokenFromRequest(req, room.code, bodyToken);
  const claims = verifyRoomMemberToken(token, room.id);
  if (!claims) {
    return {
      ok: false as const,
      response: NextResponse.json(
        { error: "membership_required", message: "Сначала войдите в комнату" },
        { status: 403 },
      ),
    };
  }
  return { ok: true as const, claims };
}

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const parsed = await parseJsonBody(req, roomPostCreateBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const hostName = user?.username || body.hostName?.trim() || "Гость";
  const now = new Date();
  const code = allocateRoomCode();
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

  const membership = issueRoomMembership({
    roomId: id,
    nickname: hostName,
    userId: user?.id ?? null,
  });

  const res = NextResponse.json({
    ok: true,
    code,
    id,
    hostName,
    hostId: user?.id || null,
    memberToken: membership.memberToken,
    memberId: membership.memberId,
  });
  res.cookies.set(
    roomMemberCookieName(code),
    membership.memberToken,
    roomMemberCookieOptions(),
  );
  // Guest host proof — separate from membership (A2a).
  if (!user) {
    const hostToken = mintRoomHostToken({ roomId: id, code });
    res.cookies.set(roomHostCookieName(code), hostToken, roomHostCookieOptions());
  }
  return res;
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

  const guestToken = await readGuestHostToken(code);
  const isHost = isRoomHost(room, user, guestToken);
  const canModerate = Boolean((user && (user.isAdmin || isHost)) || isHost);
  const memberToken = memberTokenFromRequest(req, room.code, null);
  const isMember = Boolean(verifyRoomMemberToken(memberToken, room.id));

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
    room: publicRoom(room),
    messages,
    mutes,
    queue,
    reactions,
    canModerate,
    isHost,
    isMember,
    meUsername: user?.username ?? null,
  });
}

export async function PATCH(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const parsed = await parseJsonBody(req, roomPatchBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const code = body.code.toUpperCase();

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const now = new Date();
  const guestToken = await readGuestHostToken(code);
  const bodyToken =
    "memberToken" in body && typeof body.memberToken === "string"
      ? body.memberToken
      : null;

  if ("action" in body && body.action === "cinema") {
    const patch = body as RoomPatchCinema;
    const host = isRoomHost(room, user, guestToken);
    if (!host) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const cinemaMode = Boolean(patch.cinemaMode);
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

  if ("action" in body && body.action === "silent") {
    const patch = body as RoomPatchSilent;
    const host = isRoomHost(room, user, guestToken);
    if (!host) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const silentChat = Boolean(patch.silentChat);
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

  if ("action" in body && body.action === "react") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) {
      return NextResponse.json(
        { error: "rate_limited", message: "Слишком много сообщений. Подождите." },
        { status: 429 },
      );
    }
    const patch = body as RoomPatchReact;
    const emoji = (patch.emoji || "❤️").trim() || "❤️";
    const sender =
      user?.username ||
      patch.sender?.trim() ||
      membership.claims.nickname ||
      "Гость";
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

  if ("action" in body && body.action === "queue_add") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    const patch = body as RoomPatchQueueAdd;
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
        slug: patch.slug,
        title: patch.title,
        shikimoriId: patch.shikimoriId,
        episode: patch.episode || 1,
        position,
        addedBy: user?.id || membership.claims.memberId || null,
        createdAt: now,
      })
      .run();
    return NextResponse.json({ ok: true, queueId });
  }

  if ("action" in body && body.action === "queue_remove") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    const patch = body as RoomPatchQueueRemove;
    const queueId = patch.queueId.trim();
    db.delete(roomQueue)
      .where(and(eq(roomQueue.roomId, room.id), eq(roomQueue.id, queueId)))
      .run();
    return NextResponse.json({ ok: true });
  }

  if ("action" in body && body.action === "queue_play") {
    const host = isRoomHost(room, user, guestToken);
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

  const playing = "playing" in body ? body.playing : undefined;
  const currentTime = "currentTime" in body ? body.currentTime : undefined;
  const episode = "episode" in body ? body.episode : undefined;
  const message = "message" in body ? body.message : undefined;
  const sender = "sender" in body ? body.sender : undefined;
  const hostName = "hostName" in body ? body.hostName : undefined;

  const wantsPlayback = typeof playing === "boolean" || typeof currentTime === "number";
  const wantsEpisode = typeof episode === "number";

  if (wantsPlayback || wantsEpisode) {
    const host = isRoomHost(room, user, guestToken);
    if (!host) {
      if (!message?.trim()) {
        return NextResponse.json({ error: "host_only" }, { status: 403 });
      }
    } else {
      const syncRevision = room.syncRevision + 1;
      db.update(rooms)
        .set({
          playing: typeof playing === "boolean" ? playing : room.playing,
          currentTime: typeof currentTime === "number" ? currentTime : room.currentTime,
          episode: typeof episode === "number" ? episode : room.episode,
          syncRevision,
          updatedAt: now,
        })
        .where(eq(rooms.id, room.id))
        .run();
    }
  }

  if (message?.trim()) {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) {
      return NextResponse.json(
        { error: "rate_limited", message: "Слишком много сообщений. Подождите." },
        { status: 429 },
      );
    }
    if (room.silentChat) {
      return NextResponse.json(
        {
          error: "silent_chat",
          message: "Тихий режим: только реакции, чат выключен",
        },
        { status: 403 },
      );
    }
    const chatSender =
      user?.username || sender?.trim() || membership.claims.nickname || "Гость";
    const nickKey = normalizeRoomNickname(chatSender);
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
        sender: chatSender,
        body: message.trim().slice(0, 500),
        createdAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true });
}

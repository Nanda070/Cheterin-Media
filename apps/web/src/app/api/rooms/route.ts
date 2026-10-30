import { and, asc, eq, isNull, or, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { recordPartyHistory } from "@/lib/party/history";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, roomQueue, roomReactions, rooms } from "@/lib/db/schema";
import {
  canViewRoom,
  isRoomHost,
  readGuestHostToken,
  ROOM_PRIVATE_BODY,
} from "@/lib/room/access";
import { notifyRoom } from "@/lib/room/bus";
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
  bumpChatRevision,
  isHostOnline,
  publicRoom,
  ROOM_MAX_POSITION_SEC,
  roomPositionNow,
  roomRoleOf,
  roomSocialSnapshot,
  roomSyncState,
  rosterNickname,
  type RoomRow,
} from "@/lib/room/state";
import {
  parseJsonBody,
  roomPatchBodySchema,
  roomPostCreateBodySchema,
} from "@/lib/validation";
import type {
  RoomPatchCinema,
  RoomPatchQueueAdd,
  RoomPatchQueueOpen,
  RoomPatchQueueRemove,
  RoomPatchReact,
  RoomPatchSilent,
} from "@/lib/validation/rooms";

/** Heartbeat drift (s) beyond which the host pulse re-anchors the room. */
const HEARTBEAT_CORRECT_SEC = 0.75;

function allocateRoomCode() {
  const db = getDb();
  for (let i = 0; i < 8; i++) {
    const code = makeRoomCode(6);
    const clash = db.select().from(rooms).where(eq(rooms.code, code)).get();
    if (!clash) return code;
  }
  return makeRoomCode(8);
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

/** Atomic revision bump (B6): the DB increments, never `room.syncRevision + 1`. */
function updateRoomSync(roomId: string, patch: Partial<typeof rooms.$inferInsert>) {
  return getDb()
    .update(rooms)
    .set({ ...patch, syncRevision: sql`${rooms.syncRevision} + 1` })
    .where(eq(rooms.id, roomId))
    .returning()
    .get();
}

function rateLimited() {
  return NextResponse.json(
    { error: "rate_limited", message: "Слишком много сообщений. Подождите." },
    { status: 429 },
  );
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
      syncAtMs: now.getTime(),
      hostSeenAtMs: now.getTime(),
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

  if (user) {
    recordPartyHistory({
      userId: user.id,
      kind: "room",
      ref: code,
      title: body.title,
      slug: body.slug,
      isPublic: true,
    });
  }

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
  const guestToken = await readGuestHostToken(code);
  const isHost = isRoomHost(room, user, guestToken);
  const memberToken = memberTokenFromRequest(req, room.code, null);
  const claims = verifyRoomMemberToken(memberToken, room.id);
  const isMember = Boolean(claims);
  if (!canViewRoom({ room, user, isHost, isMember })) {
    return NextResponse.json(ROOM_PRIVATE_BODY, { status: 403 });
  }
  const canModerate = Boolean(isHost || user?.isAdmin);
  const role = isHost ? "host" : roomRoleOf(room, claims);

  // B5: history is recorded on create/join; this refresh is throttled inside.
  if (user) {
    recordPartyHistory({
      userId: user.id,
      kind: "room",
      ref: room.code,
      title: room.title,
      slug: room.slug,
      isPublic: (!room.isClub || room.clubListed) && room.visibility === "public",
    });
  }

  return NextResponse.json({
    room: publicRoom(room),
    state: roomSyncState(room),
    ...roomSocialSnapshot(room.id),
    canModerate,
    isHost,
    isMember,
    role,
    memberId: claims?.memberId ?? null,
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
  const nowMs = now.getTime();
  const guestToken = await readGuestHostToken(code);
  const isHost = isRoomHost(room, user, guestToken);
  const bodyToken =
    "memberToken" in body && typeof body.memberToken === "string"
      ? body.memberToken
      : null;
  const claims = verifyRoomMemberToken(
    memberTokenFromRequest(req, room.code, bodyToken),
    room.id,
  );
  const role = isHost ? "host" : roomRoleOf(room, claims);
  // C5: a host-appointed cohost may drive playback (e.g. while the host is offline).
  const canControl = isHost || role === "cohost";

  if ("action" in body && body.action === "cinema") {
    const patch = body as RoomPatchCinema;
    if (!isHost) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const cinemaMode = Boolean(patch.cinemaMode);
    const row = updateRoomSync(room.id, { cinemaMode, updatedAt: now });
    notifyRoom(room.code);
    return NextResponse.json({
      ok: true,
      cinemaMode,
      syncRevision: row?.syncRevision ?? room.syncRevision,
    });
  }

  if ("action" in body && body.action === "silent") {
    const patch = body as RoomPatchSilent;
    if (!isHost) return NextResponse.json({ error: "host_only" }, { status: 403 });
    const silentChat = Boolean(patch.silentChat);
    db.update(rooms).set({ silentChat, updatedAt: now }).where(eq(rooms.id, room.id)).run();
    const chatRevision = bumpChatRevision(room);
    return NextResponse.json({ ok: true, silentChat, chatRevision });
  }

  if ("action" in body && body.action === "queue_open") {
    const patch = body as RoomPatchQueueOpen;
    if (!isHost) return NextResponse.json({ error: "host_only" }, { status: 403 });
    db.update(rooms)
      .set({ queueOpen: patch.queueOpen, updatedAt: now })
      .where(eq(rooms.id, room.id))
      .run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true, queueOpen: patch.queueOpen });
  }

  if ("action" in body && body.action === "react") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) return rateLimited();
    const patch = body as RoomPatchReact;
    const emoji = (patch.emoji || "❤️").trim() || "❤️";
    // C1: sender is the roster nickname for this member — body.sender is ignored.
    const sender =
      user?.username ||
      rosterNickname(room.id, membership.claims.memberId, membership.claims.nickname);
    db.insert(roomReactions)
      .values({
        id: crypto.randomUUID(),
        roomId: room.id,
        sender,
        emoji,
        createdAt: now,
      })
      .run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true });
  }

  if ("action" in body && body.action === "queue_add") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    // C3: host / cohost / dj always; other members only when the host opened the queue.
    if (!(isHost || role === "cohost" || role === "dj" || room.queueOpen)) {
      return NextResponse.json(
        { error: "queue_closed", message: "Хост закрыл очередь для гостей" },
        { status: 403 },
      );
    }
    const patch = body as RoomPatchQueueAdd;
    const last = db
      .select({ position: roomQueue.position })
      .from(roomQueue)
      .where(eq(roomQueue.roomId, room.id))
      .orderBy(sql`${roomQueue.position} DESC`)
      .limit(1)
      .get();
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
        addedBy: membership.claims.memberId,
        createdAt: now,
      })
      .run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true, queueId });
  }

  if ("action" in body && body.action === "queue_remove") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    const patch = body as RoomPatchQueueRemove;
    const queueId = patch.queueId.trim();
    const item = db
      .select()
      .from(roomQueue)
      .where(and(eq(roomQueue.roomId, room.id), eq(roomQueue.id, queueId)))
      .get();
    if (!item) return NextResponse.json({ ok: true });
    // C3: host / cohost, or the member who added it (legacy rows stored user id).
    const isAuthor =
      item.addedBy != null &&
      (item.addedBy === membership.claims.memberId ||
        (user?.id != null && item.addedBy === user.id));
    if (!(canControl || isAuthor)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    db.delete(roomQueue).where(eq(roomQueue.id, item.id)).run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true });
  }

  if ("action" in body && body.action === "queue_play") {
    if (!canControl) return NextResponse.json({ error: "host_only" }, { status: 403 });

    const next = db
      .select()
      .from(roomQueue)
      .where(eq(roomQueue.roomId, room.id))
      .orderBy(asc(roomQueue.position))
      .limit(1)
      .get();

    if (!next) return NextResponse.json({ error: "queue_empty" }, { status: 400 });

    const row = updateRoomSync(room.id, {
      slug: next.slug,
      title: next.title,
      shikimoriId: next.shikimoriId,
      episode: next.episode,
      playing: true,
      currentTime: 0,
      syncAtMs: nowMs,
      ...(isHost ? { hostSeenAtMs: nowMs } : {}),
      updatedAt: now,
    });
    db.delete(roomQueue).where(eq(roomQueue.id, next.id)).run();
    bumpChatRevision(room);

    return NextResponse.json({
      ok: true,
      syncRevision: row?.syncRevision ?? room.syncRevision,
      serverNow: nowMs,
      state: row ? roomSyncState(row, nowMs) : null,
    });
  }

  const playing = "playing" in body ? body.playing : undefined;
  const currentTime = "currentTime" in body ? body.currentTime : undefined;
  const episode = "episode" in body ? body.episode : undefined;
  const rate = "rate" in body ? body.rate : undefined;
  const duration = "duration" in body ? body.duration : undefined;
  const provider = "provider" in body ? body.provider : undefined;
  const voice = "voice" in body ? body.voice : undefined;
  const heartbeat = "heartbeat" in body ? Boolean(body.heartbeat) : false;
  const baseRevision = "baseRevision" in body ? body.baseRevision : undefined;
  const message = "message" in body ? body.message : undefined;

  const wantsPlayback =
    typeof playing === "boolean" ||
    typeof currentTime === "number" ||
    typeof rate === "number" ||
    typeof provider === "string" ||
    typeof voice === "string";
  const wantsEpisode = typeof episode === "number";

  if (wantsPlayback || wantsEpisode || heartbeat) {
    if (!canControl) {
      if (!message?.trim()) {
        return NextResponse.json({ error: "host_only" }, { status: 403 });
      }
    } else {
      const maxPos = Math.min(ROOM_MAX_POSITION_SEC, duration ?? ROOM_MAX_POSITION_SEC);
      const clampPos = (t: number) => Math.max(0, Math.min(maxPos, t));
      const hostSeen = isHost ? { hostSeenAtMs: nowMs } : {};
      const episodeChanged = wantsEpisode && episode !== room.episode;
      // Remember real episode length for Drop Night attendance (80 % rule).
      const durSec = typeof duration === "number" && duration >= 60 ? Math.round(duration) : null;
      if (episodeChanged ? durSec !== room.mediaDurationSec : durSec != null && durSec !== room.mediaDurationSec) {
        db.update(rooms).set({ mediaDurationSec: durSec }).where(eq(rooms.id, room.id)).run();
      }

      if (heartbeat && !episodeChanged) {
        const expected = roomPositionNow(room, nowMs);
        const stale = typeof baseRevision === "number" && baseRevision < room.syncRevision;
        const drift =
          typeof currentTime === "number" ? Math.abs(currentTime - expected) : 0;
        const needsCorrection =
          !stale &&
          (drift > HEARTBEAT_CORRECT_SEC ||
            (typeof playing === "boolean" && playing !== room.playing) ||
            (typeof rate === "number" && rate !== (room.rate || 1)));
        if (!needsCorrection) {
          const wasOnline = isHostOnline(room, nowMs);
          if (isHost) {
            db.update(rooms).set(hostSeen).where(eq(rooms.id, room.id)).run();
            if (!wasOnline) notifyRoom(room.code);
          }
          return NextResponse.json({
            ok: true,
            syncRevision: room.syncRevision,
            serverNow: nowMs,
            corrected: false,
          });
        }
      }

      const nextPos = episodeChanged
        ? clampPos(currentTime ?? 0)
        : clampPos(currentTime ?? roomPositionNow(room, nowMs));
      const row = updateRoomSync(room.id, {
        playing: typeof playing === "boolean" ? playing : room.playing,
        currentTime: nextPos,
        syncAtMs: nowMs,
        episode: wantsEpisode ? episode : room.episode,
        rate: typeof rate === "number" ? rate : room.rate || 1,
        provider: typeof provider === "string" ? provider || null : room.provider,
        voice: typeof voice === "string" ? voice || null : room.voice,
        ...hostSeen,
        updatedAt: now,
      });
      notifyRoom(room.code);
      if (!message?.trim()) {
        return NextResponse.json({
          ok: true,
          syncRevision: row?.syncRevision ?? room.syncRevision,
          serverNow: nowMs,
          state: row ? roomSyncState(row, nowMs) : null,
        });
      }
    }
  }

  if (message?.trim()) {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) return rateLimited();
    if (room.silentChat) {
      return NextResponse.json(
        {
          error: "silent_chat",
          message: "Тихий режим: только реакции, чат выключен",
        },
        { status: 403 },
      );
    }
    // C1: never trust body.sender — use the roster nickname of the signed member.
    const chatSender =
      user?.username ||
      rosterNickname(room.id, membership.claims.memberId, membership.claims.nickname);
    const nickKey = normalizeRoomNickname(chatSender);
    // C2: mutes match the member / account; legacy nickname rows still apply.
    const userId = user?.id ?? membership.claims.userId;
    const muted = db
      .select({ id: roomMutes.id })
      .from(roomMutes)
      .where(
        and(
          eq(roomMutes.roomId, room.id),
          or(
            eq(roomMutes.memberId, membership.claims.memberId),
            userId ? eq(roomMutes.userId, userId) : undefined,
            and(isNull(roomMutes.memberId), eq(roomMutes.nickname, nickKey)),
          ),
        ),
      )
      .get();

    if (muted || roomRoleOf(room, membership.claims) === "muted") {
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
    bumpChatRevision(room);
  }

  return NextResponse.json({ ok: true });
}

// Keep host-token verification visible in this module for invariant checks.
void verifyRoomHostToken;

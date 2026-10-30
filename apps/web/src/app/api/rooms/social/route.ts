import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  roomQueue,
  roomQueueVotes,
  roomHighlights,
  rooms,
  roomMessages,
} from "@/lib/db/schema";
import { isRoomHost, readGuestHostToken } from "@/lib/room/access";
import { bumpChatRevision, roomPositionNow, roomSyncState, rosterNickname } from "@/lib/room/state";
import {
  memberTokenFromRequest,
  rateLimitRoomChat,
  roomClientIp,
  verifyRoomMemberToken,
} from "@/lib/room/membership";
import { withApiErrorBoundary } from "@/lib/observability";
import { parseJsonBody, roomSocialPostBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

async function getRoom(code: string) {
  return getDb().select().from(rooms).where(eq(rooms.code, code)).get();
}

function requireMembership(
  req: Request,
  room: { id: string; code: string },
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

/** Room social extras: vote queue, roles, highlight, catch-up, timecode chat. */
export const POST = withApiErrorBoundary("/api/rooms/social", async (req) => {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  const parsed = await parseJsonBody(req, roomSocialPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const code = body.code.trim().toUpperCase();
  const action = body.action;
  const room = await getRoom(code);
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });
  const bodyToken =
    "memberToken" in body && typeof body.memberToken === "string"
      ? body.memberToken
      : null;

  if (action === "vote") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    const queueItemId = body.queueItemId.trim();
    const voterKey = String(
      user?.id || membership.claims.memberId || "guest",
    ).slice(0, 64);
    try {
      getDb()
        .insert(roomQueueVotes)
        .values({
          id: crypto.randomUUID(),
          queueItemId,
          voterKey,
          createdAt: new Date(),
        })
        .run();
    } catch {
      /* already voted */
    }
    const votes = getDb()
      .select({ n: sql<number>`count(*)` })
      .from(roomQueueVotes)
      .where(eq(roomQueueVotes.queueItemId, queueItemId))
      .get();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true, votes: Number(votes?.n || 0) });
  }

  if (action === "set_roles" || action === "set_visibility") {
    // X7: guest hosts prove host with their HttpOnly cookie.
    const guestToken = await readGuestHostToken(code);
    if (!(user?.isAdmin || isRoomHost(room, user, guestToken))) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (action === "set_roles") {
      patch.rolesJson = body.rolesJson.slice(0, 4000);
    }
    if (action === "set_visibility") {
      patch.visibility = body.visibility;
    }
    getDb().update(rooms).set(patch).where(eq(rooms.id, room.id)).run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true });
  }

  if (action === "reaction_highlight") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) {
      return NextResponse.json(
        { error: "rate_limited", message: "Слишком много сообщений. Подождите." },
        { status: 429 },
      );
    }
    const emoji = String(body.emoji || "👏").slice(0, 8);
    const atSec = Number(body.atSec || roomPositionNow(room) || 0);
    const existing = getDb()
      .select()
      .from(roomHighlights)
      .where(eq(roomHighlights.roomId, room.id))
      .orderBy(desc(roomHighlights.createdAt))
      .limit(1)
      .get();
    type Ev = { t: number; emoji: string; at: number };
    let events: Ev[] = [];
    if (existing) {
      try {
        events = JSON.parse(existing.eventsJson) as Ev[];
      } catch {
        events = [];
      }
    }
    const now = Date.now();
    events = events.filter((e) => now - e.t < 30_000);
    events.push({ t: now, emoji, at: atSec });
    if (existing) {
      getDb()
        .update(roomHighlights)
        .set({ eventsJson: JSON.stringify(events) })
        .where(eq(roomHighlights.id, existing.id))
        .run();
    } else {
      getDb()
        .insert(roomHighlights)
        .values({
          id: crypto.randomUUID(),
          roomId: room.id,
          eventsJson: JSON.stringify(events),
          createdAt: new Date(),
        })
        .run();
    }
    return NextResponse.json({ ok: true, events });
  }

  if (action === "timecode_chat") {
    const membership = requireMembership(req, room, bodyToken);
    if (!membership.ok) return membership.response;
    if (!(await rateLimitRoomChat(roomClientIp(req)))) {
      return NextResponse.json(
        { error: "rate_limited", message: "Слишком много сообщений. Подождите." },
        { status: 429 },
      );
    }
    // X6/C1: sender comes from the roster, never from body.sender.
    const sender = (
      user?.username ||
      rosterNickname(room.id, membership.claims.memberId, membership.claims.nickname)
    ).slice(0, 32);
    const at = Math.max(0, Math.floor(Number(body.atSec || 0)));
    const text = body.body.trim().slice(0, 400);
    const msg = `[t=${at}] ${text}`;
    getDb()
      .insert(roomMessages)
      .values({
        id: crypto.randomUUID(),
        roomId: room.id,
        sender,
        body: msg,
        createdAt: new Date(),
      })
      .run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true, body: msg });
  }

  if (action === "catch_up") {
    return NextResponse.json({
      ok: true,
      currentTime: roomPositionNow(room),
      episode: room.episode,
      playing: room.playing,
      syncRevision: room.syncRevision,
      state: roomSyncState(room),
    });
  }

  if (action === "queue_votes") {
    const items = getDb()
      .select()
      .from(roomQueue)
      .where(eq(roomQueue.roomId, room.id))
      .all();
    const withVotes = items.map((it) => {
      const n = getDb()
        .select({ n: sql<number>`count(*)` })
        .from(roomQueueVotes)
        .where(eq(roomQueueVotes.queueItemId, it.id))
        .get();
      return { ...it, votes: Number(n?.n || 0) };
    });
    withVotes.sort((a, b) => b.votes - a.votes || a.position - b.position);
    return NextResponse.json({ items: withVotes });
  }

  return NextResponse.json({ error: "unknown_action" }, { status: 400 });
});

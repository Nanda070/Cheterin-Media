import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMembers, roomMutes, rooms } from "@/lib/db/schema";
import { isRoomHost, readGuestHostToken } from "@/lib/room/access";
import { normalizeRoomNickname } from "@/lib/room/mute";
import { bumpChatRevision } from "@/lib/room/state";
import { parseJsonBody, roomMutePostBodySchema } from "@/lib/validation";

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.toUpperCase();
  if (!code) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const user = await getCurrentUser();
  const guestToken = await readGuestHostToken(code);
  const canModerate = Boolean(user?.isAdmin || isRoomHost(room, user, guestToken));
  const mutes = db
    .select({
      id: roomMutes.id,
      nickname: roomMutes.nickname,
      memberId: roomMutes.memberId,
      createdAt: roomMutes.createdAt,
    })
    .from(roomMutes)
    .where(eq(roomMutes.roomId, room.id))
    .all();

  return NextResponse.json({
    mutes: mutes.map((m) => ({
      id: m.id,
      nickname: m.nickname,
      memberId: m.memberId,
      createdAt: m.createdAt.toISOString(),
    })),
    canModerate,
  });
}

export async function POST(req: Request) {
  // C4: guest hosts moderate through their HttpOnly host cookie.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const parsed = await parseJsonBody(req, roomMutePostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const code = body.code.toUpperCase();

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const guestToken = await readGuestHostToken(code);
  if (!(user?.isAdmin || isRoomHost(room, user, guestToken))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // C2: resolve the target to a roster member so renaming can't dodge the mute.
  const member = body.memberId
    ? db
        .select()
        .from(roomMembers)
        .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.memberId, body.memberId)))
        .get()
    : db
        .select()
        .from(roomMembers)
        .where(
          and(
            eq(roomMembers.roomId, room.id),
            eq(roomMembers.nickname, body.nickname.trim()),
          ),
        )
        .get();
  const nickname = normalizeRoomNickname(member?.nickname ?? body.nickname);
  const memberId = member?.memberId ?? null;

  // Don't mute the host (by account, roster id or display name).
  const hostMemberId = room.hostId ? `u:${room.hostId}` : null;
  if (
    nickname === normalizeRoomNickname(room.hostName) ||
    (hostMemberId && memberId === hostMemberId)
  ) {
    return NextResponse.json(
      { error: "cannot_mute_host", message: "Нельзя замьютить хоста" },
      { status: 400 },
    );
  }

  const target = memberId
    ? and(eq(roomMutes.roomId, room.id), eq(roomMutes.memberId, memberId))
    : and(eq(roomMutes.roomId, room.id), eq(roomMutes.nickname, nickname));

  if (body.unmute) {
    db.delete(roomMutes).where(target).run();
    // Legacy nickname-only rows for the same person.
    db.delete(roomMutes)
      .where(and(eq(roomMutes.roomId, room.id), eq(roomMutes.nickname, nickname)))
      .run();
    bumpChatRevision(room);
    return NextResponse.json({ ok: true, unmuted: true });
  }

  const existing = db.select({ id: roomMutes.id }).from(roomMutes).where(target).get();
  if (existing) {
    return NextResponse.json({ ok: true, already: true });
  }

  db.insert(roomMutes)
    .values({
      id: crypto.randomUUID(),
      roomId: room.id,
      nickname,
      memberId,
      userId: member?.userId ?? null,
      mutedBy: user?.id ?? "guest-host",
      createdAt: new Date(),
    })
    .run();
  bumpChatRevision(room);

  return NextResponse.json({ ok: true, muted: true });
}

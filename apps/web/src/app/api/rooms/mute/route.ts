import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMutes, rooms } from "@/lib/db/schema";
import { normalizeRoomNickname } from "@/lib/room/mute";

function canModerateRoom(
  room: { hostId: string | null },
  user: { id: string; isAdmin: boolean } | null,
): boolean {
  if (!user) return false;
  if (user.isAdmin) return true;
  return Boolean(room.hostId && room.hostId === user.id);
}

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.toUpperCase();
  if (!code) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const user = await getCurrentUser();
  const mutes = db
    .select({
      id: roomMutes.id,
      nickname: roomMutes.nickname,
      createdAt: roomMutes.createdAt,
    })
    .from(roomMutes)
    .where(eq(roomMutes.roomId, room.id))
    .all();

  return NextResponse.json({
    mutes: mutes.map((m) => ({
      id: m.id,
      nickname: m.nickname,
      createdAt: m.createdAt.toISOString(),
    })),
    canModerate: canModerateRoom(room, user),
  });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  let body: { code?: string; nickname?: string; unmute?: boolean };
  try {
    body = (await req.json()) as { code?: string; nickname?: string; unmute?: boolean };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const code = (body.code || "").toUpperCase();
  const nickname = normalizeRoomNickname(body.nickname || "");
  if (!code || !nickname) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (!canModerateRoom(room, user)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  // Don't mute the host nickname itself (by display hostName).
  if (nickname === normalizeRoomNickname(room.hostName)) {
    return NextResponse.json(
      { error: "cannot_mute_host", message: "Нельзя замьютить хоста" },
      { status: 400 },
    );
  }

  if (body.unmute) {
    db.delete(roomMutes)
      .where(and(eq(roomMutes.roomId, room.id), eq(roomMutes.nickname, nickname)))
      .run();
    return NextResponse.json({ ok: true, unmuted: true });
  }

  const existing = db
    .select()
    .from(roomMutes)
    .where(and(eq(roomMutes.roomId, room.id), eq(roomMutes.nickname, nickname)))
    .get();

  if (existing) {
    return NextResponse.json({ ok: true, already: true });
  }

  db.insert(roomMutes)
    .values({
      id: crypto.randomUUID(),
      roomId: room.id,
      nickname,
      mutedBy: user.id,
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true, muted: true });
}

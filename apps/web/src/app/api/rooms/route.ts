import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, rooms } from "@/lib/db/schema";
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
  const user = await getCurrentUser();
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

  const isHost = isRoomHost(room, user, null);
  const canModerate = Boolean(user && (user.isAdmin || isHost));

  return NextResponse.json({
    room,
    messages,
    mutes,
    canModerate,
    isHost,
    meUsername: user?.username ?? null,
  });
}

export async function PATCH(req: Request) {
  const body = (await req.json()) as {
    code: string;
    playing?: boolean;
    currentTime?: number;
    episode?: number;
    message?: string;
    sender?: string;
    hostName?: string;
  };

  const code = (body.code || "").toUpperCase();
  if (!code) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const user = await getCurrentUser();
  const now = new Date();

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
      db.update(rooms)
        .set({
          playing: typeof body.playing === "boolean" ? body.playing : room.playing,
          currentTime:
            typeof body.currentTime === "number" ? body.currentTime : room.currentTime,
          episode: typeof body.episode === "number" ? body.episode : room.episode,
          updatedAt: now,
        })
        .where(eq(rooms.id, room.id))
        .run();
    }
  }

  if (body.message?.trim()) {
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

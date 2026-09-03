import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import type {
  AdminRoomDetail,
  AdminRoomRow,
  AdminRoomStatus,
} from "@/lib/admin/types";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, rooms } from "@/lib/db/schema";

const IDLE_MS = 2 * 60 * 60 * 1000;

async function requireAdminApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.isAdmin) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function roomStatus(playing: boolean, updatedAt: Date): AdminRoomStatus {
  if (playing) return "playing";
  if (Date.now() - updatedAt.getTime() > IDLE_MS) return "idle";
  return "paused";
}

function serializeRoom(
  room: typeof rooms.$inferSelect,
  counts: { messageCount: number; muteCount: number; chatterCount: number },
): AdminRoomRow {
  return {
    id: room.id,
    code: room.code,
    hostId: room.hostId,
    hostName: room.hostName,
    slug: room.slug,
    title: room.title,
    shikimoriId: room.shikimoriId,
    episode: room.episode,
    playing: Boolean(room.playing),
    currentTime: room.currentTime,
    messageCount: counts.messageCount,
    muteCount: counts.muteCount,
    chatterCount: counts.chatterCount,
    status: roomStatus(Boolean(room.playing), room.updatedAt),
    createdAt: room.createdAt.toISOString(),
    updatedAt: room.updatedAt.toISOString(),
    isClub: Boolean(room.isClub),
    clubFranchise: room.clubFranchise,
    clubSchedule: room.clubSchedule,
    clubListed: Boolean(room.clubListed),
  };
}

function loadCounts(roomId: string) {
  const db = getDb();
  const messageCount = Number(
    db
      .select({ n: sql<number>`count(*)` })
      .from(roomMessages)
      .where(eq(roomMessages.roomId, roomId))
      .get()?.n ?? 0,
  );
  const muteCount = Number(
    db
      .select({ n: sql<number>`count(*)` })
      .from(roomMutes)
      .where(eq(roomMutes.roomId, roomId))
      .get()?.n ?? 0,
  );
  const chatterCount = Number(
    db
      .select({ n: sql<number>`count(distinct ${roomMessages.sender})` })
      .from(roomMessages)
      .where(eq(roomMessages.roomId, roomId))
      .get()?.n ?? 0,
  );
  return { messageCount, muteCount, chatterCount };
}

function loadDetail(room: typeof rooms.$inferSelect): AdminRoomDetail {
  const db = getDb();
  const counts = loadCounts(room.id);
  const messages = db
    .select()
    .from(roomMessages)
    .where(eq(roomMessages.roomId, room.id))
    .orderBy(desc(roomMessages.createdAt))
    .limit(80)
    .all()
    .reverse()
    .map((m) => ({
      id: m.id,
      sender: m.sender,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    }));
  const mutes = db
    .select()
    .from(roomMutes)
    .where(eq(roomMutes.roomId, room.id))
    .orderBy(desc(roomMutes.createdAt))
    .all()
    .map((m) => ({
      id: m.id,
      nickname: m.nickname,
      mutedBy: m.mutedBy,
      createdAt: m.createdAt.toISOString(),
    }));

  return {
    ...serializeRoom(room, counts),
    messages,
    mutes,
  };
}

export async function GET(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate) return gate.error;

  const url = new URL(req.url);
  const id = url.searchParams.get("id")?.trim() || "";
  const code = url.searchParams.get("code")?.trim().toUpperCase() || "";

  const db = getDb();

  if (id || code) {
    const room = id
      ? db.select().from(rooms).where(eq(rooms.id, id)).get()
      : db.select().from(rooms).where(eq(rooms.code, code)).get();
    if (!room) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    return NextResponse.json({ room: loadDetail(room) });
  }

  const rows = db.select().from(rooms).orderBy(desc(rooms.createdAt)).all();
  const list = rows.map((room) => serializeRoom(room, loadCounts(room.id)));
  return NextResponse.json({ rooms: list });
}

type DeleteBody = {
  roomId?: string;
  code?: string;
};

export async function DELETE(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate) return gate.error;

  let body: DeleteBody;
  try {
    body = (await req.json()) as DeleteBody;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const roomId = typeof body.roomId === "string" ? body.roomId.trim() : "";
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";
  if (!roomId && !code) {
    return NextResponse.json({ error: "room_required" }, { status: 400 });
  }

  const db = getDb();
  const room = roomId
    ? db.select().from(rooms).where(eq(rooms.id, roomId)).get()
    : db.select().from(rooms).where(eq(rooms.code, code)).get();

  if (!room) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  db.delete(rooms).where(eq(rooms.id, room.id)).run();
  return NextResponse.json({ ok: true, deleted: true, id: room.id, code: room.code });
}

type PatchBody = {
  roomId?: string;
  action?: "clear_messages" | "set_club";
  isClub?: boolean;
  clubFranchise?: string | null;
  clubSchedule?: string | null;
  clubListed?: boolean;
};

export async function PATCH(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate) return gate.error;

  let body: PatchBody;
  try {
    body = (await req.json()) as PatchBody;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const roomId = typeof body.roomId === "string" ? body.roomId.trim() : "";
  if (!roomId) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.id, roomId)).get();
  if (!room) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (body.action === "set_club" || body.isClub !== undefined) {
    const patch: Partial<typeof rooms.$inferInsert> = { updatedAt: new Date() };
    if (typeof body.isClub === "boolean") patch.isClub = body.isClub;
    if ("clubFranchise" in body) {
      patch.clubFranchise =
        body.clubFranchise === null ? null : String(body.clubFranchise || "").slice(0, 120) || null;
    }
    if ("clubSchedule" in body) {
      patch.clubSchedule =
        body.clubSchedule === null ? null : String(body.clubSchedule || "").slice(0, 200) || null;
    }
    if (typeof body.clubListed === "boolean") patch.clubListed = body.clubListed;
    db.update(rooms).set(patch).where(eq(rooms.id, room.id)).run();
    const fresh = db.select().from(rooms).where(eq(rooms.id, room.id)).get()!;
    return NextResponse.json({ ok: true, room: loadDetail(fresh) });
  }

  if (body.action !== "clear_messages") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  db.delete(roomMessages).where(eq(roomMessages.roomId, room.id)).run();
  return NextResponse.json({ ok: true, cleared: true, room: loadDetail(room) });
}

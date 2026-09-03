import { desc, eq, sql } from "drizzle-orm";
import { AdminShell } from "@/components/admin-shell";
import { AdminRoomsPanel } from "@/components/admin-rooms-panel";
import type { AdminRoomRow, AdminRoomStatus } from "@/lib/admin/types";
import { getAdminAlertStrip } from "@/lib/admin/alerts";
import { requireAdmin } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, rooms } from "@/lib/db/schema";

export const metadata = { title: "Админ · Комнаты" };

const IDLE_MS = 2 * 60 * 60 * 1000;

function roomStatus(playing: boolean, updatedAt: Date): AdminRoomStatus {
  if (playing) return "playing";
  if (Date.now() - updatedAt.getTime() > IDLE_MS) return "idle";
  return "paused";
}

function loadRooms(): AdminRoomRow[] {
  const db = getDb();
  const rows = db.select().from(rooms).orderBy(desc(rooms.createdAt)).all();

  return rows.map((room) => {
    const messageCount = Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(roomMessages)
        .where(eq(roomMessages.roomId, room.id))
        .get()?.n ?? 0,
    );
    const muteCount = Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(roomMutes)
        .where(eq(roomMutes.roomId, room.id))
        .get()?.n ?? 0,
    );
    const chatterCount = Number(
      db
        .select({ n: sql<number>`count(distinct ${roomMessages.sender})` })
        .from(roomMessages)
        .where(eq(roomMessages.roomId, room.id))
        .get()?.n ?? 0,
    );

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
      messageCount,
      muteCount,
      chatterCount,
      status: roomStatus(Boolean(room.playing), room.updatedAt),
      createdAt: room.createdAt.toISOString(),
      updatedAt: room.updatedAt.toISOString(),
    };
  });
}

export default async function AdminRoomsPage() {
  const me = await requireAdmin();
  const roomRows = loadRooms();
  const alerts = getAdminAlertStrip();

  return (
    <AdminShell
      active="rooms"
      username={me.username}
      title="Комнаты"
      description="Управление комнатами"
      alerts={alerts}
    >
      <AdminRoomsPanel initialRooms={roomRows} />
    </AdminShell>
  );
}

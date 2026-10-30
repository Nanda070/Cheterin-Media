import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { RoomView } from "@/components/room-view";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { rooms } from "@/lib/db/schema";
import { resolveRoomSources } from "@/lib/room/sources";

export default async function RoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: raw } = await params;
  const code = String(raw || "").toUpperCase();
  if (!code) notFound();

  const room = getDb().select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) notFound();

  const user = await getCurrentUser();
  const initialIsHost = Boolean(room.hostId && user?.id === room.hostId);

  const { sources, bridgeOk } = await resolveRoomSources({
    slug: room.slug,
    title: room.title,
    episode: room.episode,
  });

  return (
    <RoomView
      initialRoom={{
        code: room.code,
        title: room.title,
        slug: room.slug,
        episode: room.episode,
        playing: room.playing,
        currentTime: room.currentTime,
        syncRevision: room.syncRevision,
        provider: room.provider,
        voice: room.voice,
        silentChat: room.silentChat,
        queueOpen: room.queueOpen,
        hostName: room.hostName,
        hostId: room.hostId,
        shikimoriId: room.shikimoriId,
      }}
      sources={sources}
      bridgeOk={bridgeOk}
      initialIsHost={initialIsHost}
    />
  );
}

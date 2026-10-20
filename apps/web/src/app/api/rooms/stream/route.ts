import { and, asc, eq, gt } from "drizzle-orm";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { roomMessages, roomMutes, roomQueue, roomReactions, rooms } from "@/lib/db/schema";
import { roomHostCookieName, verifyRoomHostToken } from "@/lib/room/host-token";
import { rateLimitRoomSse, roomClientIp } from "@/lib/room/membership";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function snapshot(code: string, userId: string | null, guestHostToken?: string) {
  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return null;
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
  // Same rule as GET /api/rooms: guest rooms (no hostId) prove host via the
  // HttpOnly cookie, otherwise SSE would flip guest hosts back to isHost=false.
  const isHost = room.hostId
    ? Boolean(userId && userId === room.hostId)
    : verifyRoomHostToken(guestHostToken, { roomId: room.id, code: room.code });
  return { room, messages, mutes, queue, reactions, isHost };
}

/** SSE room sync. Clients fall back to GET poll if EventSource fails. */
export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code")?.toUpperCase();
  if (!code) {
    return new Response(JSON.stringify({ error: "bad_request" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  if (!(await rateLimitRoomSse(roomClientIp(req)))) {
    return new Response(JSON.stringify({ error: "rate_limited" }), {
      status: 429,
      headers: { "Content-Type": "application/json" },
    });
  }

  const user = await getCurrentUser();
  const guestHostToken = (await cookies()).get(roomHostCookieName(code))?.value;
  const encoder = new TextEncoder();
  let lastRev = -1;
  let lastReact = "";

  const stream = new ReadableStream({
    start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      const ping = () => controller.enqueue(encoder.encode(`: ping\n\n`));
      const tick = () => {
        try {
          const data = snapshot(code, user?.id || null, guestHostToken);
          if (!data) {
            send({ error: "not_found" });
            controller.close();
            return;
          }
          const rev = data.room.syncRevision;
          const reactKey = data.reactions.map((r) => r.id).join(",");
          if (rev !== lastRev || reactKey !== lastReact) {
            lastRev = rev;
            lastReact = reactKey;
            send(data);
          } else {
            ping();
          }
        } catch {
          ping();
        }
      };
      tick();
      const id = setInterval(tick, 900);
      const t = setTimeout(() => {
        clearInterval(id);
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      }, 25 * 60 * 1000);
      const abort = () => {
        clearInterval(id);
        clearTimeout(t);
        try {
          controller.close();
        } catch {
          /* ignore */
        }
      };
      req.signal.addEventListener("abort", abort);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

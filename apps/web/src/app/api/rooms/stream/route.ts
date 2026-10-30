import { getCurrentUser } from "@/lib/auth/session";
import { canViewRoom, isRoomHost, readGuestHostToken, ROOM_PRIVATE_BODY } from "@/lib/room/access";
import { onRoomChange } from "@/lib/room/bus";
import {
  memberTokenFromRequest,
  rateLimitRoomSse,
  roomClientIp,
  verifyRoomMemberToken,
} from "@/lib/room/membership";
import {
  getRoomByCode,
  isHostOnline,
  publicRoom,
  roomSocialSnapshot,
  roomSyncState,
  touchRoomMember,
} from "@/lib/room/state";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const POLL_MS = 2000;
const PING_MS = 15_000;
const MAX_LIFETIME_MS = 25 * 60 * 1000;

/**
 * One poll timer + bus listener per room, shared by every subscriber (B3):
 * a PATCH fires `notifyRoom` → immediate broadcast; the 2 s DB poll is only the
 * fallback for writes made by another process.
 */
type Hub = {
  subs: Set<() => void>;
  timer: ReturnType<typeof setInterval>;
  off: () => void;
};
const hubs = new Map<string, Hub>();

function subscribe(code: string, fn: () => void): () => void {
  let hub = hubs.get(code);
  if (!hub) {
    const subs = new Set<() => void>();
    const fire = () => {
      for (const s of [...subs]) s();
    };
    hub = { subs, timer: setInterval(fire, POLL_MS), off: onRoomChange(code, fire) };
    hubs.set(code, hub);
  }
  hub.subs.add(fn);
  return () => {
    const h = hubs.get(code);
    if (!h) return;
    h.subs.delete(fn);
    if (h.subs.size === 0) {
      clearInterval(h.timer);
      h.off();
      hubs.delete(code);
    }
  };
}

function lastEventKey(req: Request, url: URL): string {
  return req.headers.get("last-event-id") || url.searchParams.get("lastEventId") || "";
}

/** SSE room sync. Clients fall back to GET poll if EventSource fails. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code")?.toUpperCase();
  const json = (body: unknown, status: number) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  if (!code) return json({ error: "bad_request" }, 400);

  const first = getRoomByCode(code);
  if (!first) return json({ error: "not_found" }, 404);

  const user = await getCurrentUser();
  const guestHostToken = await readGuestHostToken(code);
  const claims = verifyRoomMemberToken(memberTokenFromRequest(req, code, null), first.id);

  // B9: limit per member (fallback IP) with a ceiling that tolerates reconnects.
  const limiterKey = claims?.memberId ? `m:${claims.memberId}` : roomClientIp(req);
  if (!(await rateLimitRoomSse(limiterKey))) return json({ error: "rate_limited" }, 429);

  if (
    !canViewRoom({
      room: first,
      user,
      isHost: isRoomHost(first, user, guestHostToken),
      isMember: Boolean(claims),
    })
  ) {
    return json(ROOM_PRIVATE_BODY, 403);
  }
  if (claims) touchRoomMember(first.id, claims.memberId);

  const encoder = new TextEncoder();
  const resumeKey = lastEventKey(req, url);
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      let lastKey = resumeKey;
      let lastReact = "";
      let unsub: (() => void) | null = null;
      let lifetime: ReturnType<typeof setTimeout> | null = null;
      let pinger: ReturnType<typeof setInterval> | null = null;

      const close = () => {
        if (closed) return;
        closed = true;
        unsub?.();
        if (lifetime) clearTimeout(lifetime);
        if (pinger) clearInterval(pinger);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      cleanup = close;
      const write = (chunk: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          close(); // B4: a dead client must not keep timers alive.
        }
      };

      const tick = () => {
        if (closed) return;
        try {
          const room = getRoomByCode(code);
          if (!room) {
            write(`data: ${JSON.stringify({ error: "not_found" })}\n\n`);
            close();
            return;
          }
          const social = roomSocialSnapshot(room.id);
          const reactKey = social.reactions.map((r) => r.id).join(",");
          const key = `${room.syncRevision}.${room.chatRevision}`;
          const fullKey = `${key}.${isHostOnline(room) ? 1 : 0}`;
          if (fullKey === lastKey && reactKey === lastReact) return;
          lastKey = fullKey;
          lastReact = reactKey;
          const isHost = isRoomHost(room, user, guestHostToken);
          write(
            `id: ${key}\ndata: ${JSON.stringify({
              room: publicRoom(room),
              state: roomSyncState(room),
              ...social,
              isHost,
            })}\n\n`,
          );
        } catch {
          /* transient DB error — next tick retries */
        }
      };

      write(`retry: 2000\n\n`);
      tick();
      // Always send a first snapshot even when Last-Event-ID matches.
      if (resumeKey) {
        lastKey = "";
        tick();
      }
      unsub = subscribe(code, tick);
      pinger = setInterval(() => write(`: ping\n\n`), PING_MS);
      lifetime = setTimeout(close, MAX_LIFETIME_MS);
      req.signal.addEventListener("abort", close);
    },
    cancel() {
      cleanup();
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

import { and, desc, eq, sql } from "drizzle-orm";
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

export const dynamic = "force-dynamic";

async function getRoom(code: string) {
  return getDb().select().from(rooms).where(eq(rooms.code, code)).get();
}

/** Room social extras: vote queue, roles, highlight, catch-up, timecode chat. */
export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  let body: {
    code?: string;
    action?: string;
    queueItemId?: string;
    voterKey?: string;
    rolesJson?: string;
    visibility?: string;
    emoji?: string;
    atSec?: number;
    body?: string;
    sender?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const code = String(body.code || "").trim().toUpperCase();
  const action = String(body.action || "").trim();
  const room = await getRoom(code);
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  if (action === "vote") {
    const queueItemId = String(body.queueItemId || "").trim();
    const voterKey = String(body.voterKey || user?.id || "guest").slice(0, 64);
    if (!queueItemId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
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
    return NextResponse.json({ ok: true, votes: Number(votes?.n || 0) });
  }

  if (action === "set_roles" || action === "set_visibility") {
    if (!user || (user.id !== room.hostId && !user.isAdmin)) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const patch: Record<string, unknown> = { updatedAt: new Date() };
    if (action === "set_roles" && typeof body.rolesJson === "string") {
      patch.rolesJson = body.rolesJson.slice(0, 4000);
    }
    if (action === "set_visibility" && body.visibility) {
      const v = String(body.visibility);
      if (["public", "friends", "followers"].includes(v)) patch.visibility = v;
    }
    getDb().update(rooms).set(patch).where(eq(rooms.id, room.id)).run();
    return NextResponse.json({ ok: true });
  }

  if (action === "reaction_highlight") {
    const emoji = String(body.emoji || "👏").slice(0, 8);
    const atSec = Number(body.atSec || room.currentTime || 0);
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
    const sender = String(body.sender || user?.username || "guest").slice(0, 32);
    const at = Math.max(0, Math.floor(Number(body.atSec || 0)));
    const text = String(body.body || "").trim().slice(0, 400);
    if (!text) return NextResponse.json({ error: "empty" }, { status: 400 });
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
    return NextResponse.json({ ok: true, body: msg });
  }

  if (action === "catch_up") {
    return NextResponse.json({
      ok: true,
      currentTime: room.currentTime,
      episode: room.episode,
      playing: room.playing,
      syncRevision: room.syncRevision,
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
}

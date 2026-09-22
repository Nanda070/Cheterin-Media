import { and, asc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dropLobbyMessages, dropLobbyVotes, dropNights } from "@/lib/db/schema";
import { syncDropLifecycle } from "@/lib/drops/lifecycle";

const LOBBY_MS = 10 * 60 * 1000;

function lobbyWindow(startsAt: Date, now = new Date()) {
  const startMs = startsAt.getTime();
  const openAt = startMs - LOBBY_MS;
  const nowMs = now.getTime();
  return {
    open: nowMs >= openAt && nowMs < startMs,
    openAt: new Date(openAt).toISOString(),
    startsAt: startsAt.toISOString(),
    msLeft: Math.max(0, startMs - nowMs),
  };
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ publicId: string }> },
) {
  const { publicId } = await ctx.params;
  syncDropLifecycle();
  const db = getDb();
  const drop = db.select().from(dropNights).where(eq(dropNights.publicId, publicId)).get();
  if (!drop || drop.status === "cancelled") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const window = lobbyWindow(drop.startsAt);
  const messages = db
    .select()
    .from(dropLobbyMessages)
    .where(eq(dropLobbyMessages.dropId, drop.id))
    .orderBy(asc(dropLobbyMessages.createdAt))
    .all()
    .slice(-60)
    .map((m) => ({
      id: m.id,
      sender: m.sender,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    }));

  const votes = db
    .select()
    .from(dropLobbyVotes)
    .where(eq(dropLobbyVotes.dropId, drop.id))
    .all();

  const tally: Record<string, number> = {};
  for (const v of votes) {
    tally[v.choice] = (tally[v.choice] || 0) + 1;
  }

  return NextResponse.json({
    status: drop.status,
    title: drop.title,
    episode: drop.episode,
    lobby: window,
    messages,
    votes: tally,
    voteCount: votes.length,
  });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ publicId: string }> },
) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const { publicId } = await ctx.params;
  syncDropLifecycle();
  const db = getDb();
  const drop = db.select().from(dropNights).where(eq(dropNights.publicId, publicId)).get();
  if (!drop || drop.status === "cancelled") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const window = lobbyWindow(drop.startsAt);
  if (!window.open && drop.status !== "scheduled") {
    return NextResponse.json({ error: "lobby_closed" }, { status: 400 });
  }
  if (!window.open) {
    return NextResponse.json(
      { error: "lobby_not_open", message: "Лобби открывается за 10 минут до старта" },
      { status: 400 },
    );
  }

  let body: { action?: string; message?: string; choice?: string; sender?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const action = (body.action || "").trim();
  const sender = user?.username || body.sender?.trim() || "Гость";
  const now = new Date();

  if (action === "chat") {
    const text = (body.message || "").trim().slice(0, 400);
    if (!text) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    db.insert(dropLobbyMessages)
      .values({
        id: crypto.randomUUID(),
        dropId: drop.id,
        sender,
        body: text,
        createdAt: now,
      })
      .run();
    return NextResponse.json({ ok: true });
  }

  if (action === "vote") {
    const choice = (body.choice || "keep").trim().slice(0, 80);
    const voterKey = user?.id || `guest:${sender.toLowerCase()}`;
    const existing = db
      .select()
      .from(dropLobbyVotes)
      .where(and(eq(dropLobbyVotes.dropId, drop.id), eq(dropLobbyVotes.voterKey, voterKey)))
      .get();
    if (existing) {
      db.update(dropLobbyVotes)
        .set({ choice, createdAt: now })
        .where(eq(dropLobbyVotes.id, existing.id))
        .run();
    } else {
      db.insert(dropLobbyVotes)
        .values({
          id: crypto.randomUUID(),
          dropId: drop.id,
          voterKey,
          choice,
          createdAt: now,
        })
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "bad_action" }, { status: 400 });
}

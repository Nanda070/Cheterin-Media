import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dropLobbyMessages, dropLobbyVotes, dropNights } from "@/lib/db/schema";
import {
  DROP_GUEST_COOKIE,
  dropGuestCookieOptions,
  dropGuestIdFromRequest,
  guestDisplayName,
  mintDropGuestToken,
} from "@/lib/drops/guest";
import { syncDropLifecycle } from "@/lib/drops/lifecycle";
import { allowRateLimit, clientIpFromHeaders, rateLimitKey } from "@/lib/http/rate-limit";
import { dropLobbyPostBodySchema, parseJsonBody } from "@/lib/validation";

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
    .orderBy(desc(dropLobbyMessages.createdAt))
    .limit(60)
    .all()
    .reverse()
    .map((m) => ({
      id: m.id,
      sender: m.sender,
      body: m.body,
      createdAt: m.createdAt.toISOString(),
    }));

  const votes = db
    .select({ choice: dropLobbyVotes.choice, n: sql<number>`count(*)` })
    .from(dropLobbyVotes)
    .where(eq(dropLobbyVotes.dropId, drop.id))
    .groupBy(dropLobbyVotes.choice)
    .all();

  const tally: Record<string, number> = {};
  let voteCount = 0;
  for (const v of votes) {
    tally[v.choice] = Number(v.n);
    voteCount += Number(v.n);
  }

  return NextResponse.json({
    status: drop.status,
    title: drop.title,
    episode: drop.episode,
    lobby: window,
    messages,
    votes: tally,
    voteCount,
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

  const ip = clientIpFromHeaders(req);
  if (
    !(await allowRateLimit(rateLimitKey("drop-lobby", "post", user?.id ?? ip), {
      max: 20,
      windowMs: 60_000,
    }))
  ) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  const parsed = await parseJsonBody(req, dropLobbyPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  // Identity comes from the session or a signed guest cookie, never the body.
  let guestId: string | null = null;
  let newGuestToken: string | null = null;
  if (!user) {
    guestId = dropGuestIdFromRequest(req);
    if (!guestId) {
      const minted = mintDropGuestToken();
      guestId = minted.guestId;
      newGuestToken = minted.token;
    }
  }
  const sender = user ? user.username : guestDisplayName(body.sender);
  const voterKey = user ? user.id : `guest:${guestId}`;
  const now = new Date();
  const done = (payload: object) => {
    const res = NextResponse.json(payload);
    if (newGuestToken) res.cookies.set(DROP_GUEST_COOKIE, newGuestToken, dropGuestCookieOptions());
    return res;
  };

  if (body.action === "chat") {
    db.insert(dropLobbyMessages)
      .values({
        id: crypto.randomUUID(),
        dropId: drop.id,
        sender,
        body: body.message,
        createdAt: now,
      })
      .run();
    return done({ ok: true });
  }

  if (body.action === "vote") {
    const choice = body.choice;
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
    return done({ ok: true });
  }

  return NextResponse.json({ error: "bad_action" }, { status: 400 });
}

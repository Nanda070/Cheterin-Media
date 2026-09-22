import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { rooms } from "@/lib/db/schema";
import { clientIpFromHeaders } from "@/lib/http/rate-limit";
import {
  createRoomInvite,
  rateLimitInviteCreate,
  rateLimitInviteGuess,
  redeemRoomInvite,
} from "@/lib/room/invites";

/** Host creates a short-lived guest invite code. */
export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  let body: { roomCode?: string; hostName?: string; maxUses?: number };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const roomCode = (body.roomCode || "").trim().toUpperCase();
  if (!roomCode) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const room = db.select().from(rooms).where(eq(rooms.code, roomCode)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const isHost =
    (user && room.hostId && user.id === room.hostId) ||
    (!room.hostId &&
      body.hostName?.trim() &&
      body.hostName.trim() === room.hostName) ||
    Boolean(user?.isAdmin);

  if (!isHost) {
    return NextResponse.json({ error: "host_only" }, { status: 403 });
  }

  const createKey = user?.id || clientIpFromHeaders(req);
  if (!(await rateLimitInviteCreate(createKey))) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много кодов. Подождите." },
      { status: 429 },
    );
  }

  const invite = createRoomInvite({
    roomId: room.id,
    createdBy: user?.id || null,
    maxUses: body.maxUses,
  });
  if (!invite) {
    return NextResponse.json({ error: "failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ...invite });
}

/** Guest redeems invite code → room code. */
export async function PUT(req: Request) {
  if (!(await rateLimitInviteGuess(clientIpFromHeaders(req)))) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много попыток. Подождите." },
      { status: 429 },
    );
  }

  let body: { code?: string; displayName?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const result = redeemRoomInvite(body.code || "");
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  const displayName =
    typeof body.displayName === "string"
      ? body.displayName.trim().slice(0, 32) || "Гость"
      : "Гость";

  return NextResponse.json({
    ok: true,
    roomCode: result.roomCode,
    title: result.title,
    displayName,
  });
}

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { rooms } from "@/lib/db/schema";
import {
  canViewRoom,
  isRoomHost,
  readGuestHostToken,
  roomMemberClaims,
  ROOM_PRIVATE_BODY,
} from "@/lib/room/access";
import {
  issueRoomMembership,
  rateLimitRoomJoin,
  roomClientIp,
  roomMemberCookieName,
  roomMemberCookieOptions,
} from "@/lib/room/membership";
import { parseJsonBody, roomJoinBodySchema } from "@/lib/validation";

export const dynamic = "force-dynamic";

/** Explicit join → roster row + signed member token (cookie + body). */
export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  if (!(await rateLimitRoomJoin(roomClientIp(req)))) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много входов. Подождите." },
      { status: 429 },
    );
  }

  const parsed = await parseJsonBody(req, roomJoinBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const code = body.code.toUpperCase();

  const room = getDb().select().from(rooms).where(eq(rooms.code, code)).get();
  if (!room) return NextResponse.json({ error: "not_found" }, { status: 404 });

  // X5: friends/followers rooms need friendship, an existing membership or an invite.
  if (
    !canViewRoom({
      room,
      user,
      isHost: isRoomHost(room, user, await readGuestHostToken(room.code)),
      isMember: Boolean(roomMemberClaims(req, room)),
    })
  ) {
    return NextResponse.json(ROOM_PRIVATE_BODY, { status: 403 });
  }

  const nickname =
    user?.username || body.nickname?.trim() || "Гость";

  const membership = issueRoomMembership({
    roomId: room.id,
    nickname,
    userId: user?.id ?? null,
  });

  const res = NextResponse.json({
    ok: true,
    code: room.code,
    nickname: membership.nickname,
    memberId: membership.memberId,
    memberToken: membership.memberToken,
  });
  res.cookies.set(
    roomMemberCookieName(room.code),
    membership.memberToken,
    roomMemberCookieOptions(),
  );
  return res;
}

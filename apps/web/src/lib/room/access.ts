import { and, eq, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { friendships, userFollows } from "@/lib/db/schema";
import { roomHostCookieName, verifyRoomHostToken } from "@/lib/room/host-token";
import {
  memberTokenFromRequest,
  verifyRoomMemberToken,
  type RoomMemberClaims,
} from "@/lib/room/membership";
import type { RoomRow } from "@/lib/room/state";

export async function readGuestHostToken(code: string): Promise<string | undefined> {
  const store = await cookies();
  return store.get(roomHostCookieName(code))?.value;
}

/**
 * Host = session user matches hostId, or valid HttpOnly guest host cookie (A2a).
 * Client hostName / sender never grants host.
 */
export function isRoomHost(
  room: Pick<RoomRow, "id" | "code" | "hostId">,
  user: { id: string } | null,
  guestHostToken?: string | null,
): boolean {
  if (room.hostId) {
    return Boolean(user?.id && user.id === room.hostId);
  }
  return verifyRoomHostToken(guestHostToken, {
    roomId: room.id,
    code: room.code,
  });
}

export function roomMemberClaims(
  req: Request,
  room: Pick<RoomRow, "id" | "code">,
  bodyToken?: string | null,
): RoomMemberClaims | null {
  return verifyRoomMemberToken(memberTokenFromRequest(req, room.code, bodyToken), room.id);
}

function areFriends(a: string, b: string): boolean {
  return Boolean(
    getDb()
      .select({ id: friendships.id })
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "accepted"),
          or(
            and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
            and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
          ),
        ),
      )
      .get(),
  );
}

function follows(viewerId: string, targetId: string): boolean {
  return Boolean(
    getDb()
      .select({ id: userFollows.id })
      .from(userFollows)
      .where(and(eq(userFollows.followerId, viewerId), eq(userFollows.followingId, targetId)))
      .get(),
  );
}

/**
 * X5: enforce `rooms.visibility`. Host, admins and existing members (joined
 * earlier or via a host-issued invite code) always pass; `friends` needs an
 * accepted friendship with the host, `followers` also accepts followers.
 * Guest-hosted rooms have no account to befriend → invite-only.
 */
export function canViewRoom(opts: {
  room: Pick<RoomRow, "hostId" | "visibility">;
  user: { id: string; isAdmin?: boolean } | null;
  isHost: boolean;
  isMember: boolean;
}): boolean {
  const vis = opts.room.visibility || "public";
  if (vis === "public") return true;
  if (opts.isHost || opts.isMember || opts.user?.isAdmin) return true;
  const viewerId = opts.user?.id;
  const hostId = opts.room.hostId;
  if (!viewerId || !hostId) return false;
  if (vis === "friends") return areFriends(viewerId, hostId);
  if (vis === "followers") return areFriends(viewerId, hostId) || follows(viewerId, hostId);
  return false;
}

export const ROOM_PRIVATE_BODY = {
  error: "room_private",
  message: "Комната только для друзей хоста — попросите у хоста гостевой код",
} as const;

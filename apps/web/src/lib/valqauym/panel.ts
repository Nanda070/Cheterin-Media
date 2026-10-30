import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { getCurrentUser, type AuthUser } from "@/lib/auth/session";
import { writeAdminAudit } from "@/lib/admin/audit";
import { isTeam404Member } from "@/lib/auth/team";
import { getDb } from "@/lib/db";
import {
  commentReports,
  comments,
  dropNights,
  roomMembers,
  roomMutes,
  rooms,
  users,
  valqauymAttendance,
} from "@/lib/db/schema";
import { makeDropPublicId } from "@/lib/drops/ids";
import { ensureDropRoom } from "@/lib/drops/lifecycle";
import { bumpChatRevision } from "@/lib/room/state";
import { absoluteUrl } from "@/lib/site-url";
import { attendeesForDrop, requeueAttendance } from "./attendance";
import { VALQAUYM_COMMUNITY, valqauymEnabled } from "./config";
import { refreshValqauymMembership, valqauymView } from "./membership";
import { canHoldComment, isValqauymScoped } from "./scope";

/**
 * Cached (no network) check for UI hints such as the comment hold button.
 * The panel API still re-checks via getValqauymAdmin on every action.
 */
export function canUseValqauymPanel(
  user:
    | (Pick<AuthUser, "impersonating" | "banned" | "email" | "username" | "discordId"> & {
        valqauymMember: boolean;
        valqauymAdmin: boolean;
      })
    | null
    | undefined,
): boolean {
  if (!valqauymEnabled() || !user || user.impersonating || user.banned) return false;
  return isTeam404Member(user) || valqauymView(user).admin;
}

/** Real (non-impersonated) session of Team 404 or a currently confirmed Val Qauym admin. */
export async function getValqauymAdmin(): Promise<AuthUser | null> {
  if (!valqauymEnabled()) return null;
  const user = await getCurrentUser();
  if (!user || user.impersonating || user.banned) return null;
  if (isTeam404Member(user)) return user;
  await refreshValqauymMembership(user);
  const fresh = getDb().select().from(users).where(eq(users.id, user.id)).get();
  if (!fresh || !valqauymView(fresh).admin) return null;
  return user;
}

function makeRoomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export function panelOverview() {
  const db = getDb();
  const drops = db
    .select()
    .from(dropNights)
    .where(eq(dropNights.community, VALQAUYM_COMMUNITY))
    .orderBy(desc(dropNights.startsAt))
    .limit(30)
    .all();
  const outbox = new Map(db.select().from(valqauymAttendance).all().map((r) => [r.dropId, r]));
  const roomRows = db
    .select()
    .from(rooms)
    .where(eq(rooms.community, VALQAUYM_COMMUNITY))
    .orderBy(desc(rooms.createdAt))
    .limit(30)
    .all();
  const members = db
    .select({
      username: users.username,
      displayName: users.displayName,
      admin: users.valqauymAdmin,
      show: users.showValqauymBadge,
      checkedAt: users.valqauymCheckedAt,
    })
    .from(users)
    .where(
      and(isNotNull(users.discordId), or(eq(users.valqauymMember, true), eq(users.valqauymAdmin, true))),
    )
    .orderBy(users.username)
    .limit(500)
    .all();

  return {
    drops: drops.map((d) => {
      const attendees = d.status === "cancelled" ? [] : attendeesForDrop(d);
      const ob = outbox.get(d.id);
      return {
        id: d.id,
        publicId: d.publicId,
        title: d.title,
        slug: d.slug,
        episode: d.episode,
        startsAt: d.startsAt.toISOString(),
        status: d.status,
        roomCode: d.roomCode,
        reward: d.valqauymReward,
        attendees: attendees.map((a) => a.username),
        rewardTotal: d.valqauymReward != null ? d.valqauymReward * attendees.length : null,
        attendance: ob
          ? {
              sentAt: ob.sentAt?.toISOString() ?? null,
              attempts: ob.attempts,
              lastError: ob.lastError,
              givenUp: Boolean(ob.givenUpAt),
              count: (JSON.parse(ob.body) as { discord_ids: string[] }).discord_ids.length,
            }
          : null,
      };
    }),
    rooms: roomRows.map((r) => ({
      code: r.code,
      title: r.title,
      episode: r.episode,
      guestLink: absoluteUrl(`/room/${r.code}`),
      members: db
        .select({ memberId: roomMembers.memberId, nickname: roomMembers.nickname })
        .from(roomMembers)
        .where(eq(roomMembers.roomId, r.id))
        .all(),
    })),
    members: members.map((m) => ({
      username: m.username,
      displayName: m.displayName,
      badge: !m.show ? "скрыт" : m.admin ? "ValQauym Admin" : "VALQAUYM × Chetmedia",
      checkedAt: m.checkedAt?.toISOString() ?? null,
    })),
  };
}

export type PanelAction =
  | {
      action: "drop_create";
      title: string;
      slug: string;
      shikimoriId: number;
      episode: number;
      startsAt: string;
      reward?: number | null;
    }
  | { action: "drop_reschedule"; dropId: string; startsAt: string }
  | { action: "drop_cancel"; dropId: string }
  | { action: "drop_reward"; dropId: string; reward: number | null }
  | { action: "attendance_resend"; dropId: string }
  | { action: "room_create"; title: string; slug: string; shikimoriId: number; episode: number }
  | { action: "room_mute"; code: string; memberId: string }
  | { action: "room_kick"; code: string; memberId: string }
  | { action: "room_close"; code: string }
  | { action: "comment_hold"; commentId: string };

export type PanelResult =
  | ({ ok: true } & Record<string, unknown>)
  | { ok: false; status: number; error: string };
const notFound: PanelResult = { ok: false, status: 404, error: "not_found" };

function scopedDrop(id: string) {
  const d = getDb().select().from(dropNights).where(eq(dropNights.id, id)).get();
  return d && isValqauymScoped(d) ? d : null;
}
function scopedRoom(code: string) {
  const r = getDb().select().from(rooms).where(eq(rooms.code, code.toUpperCase())).get();
  return r && isValqauymScoped(r) ? r : null;
}

export function runPanelAction(actor: { id: string; username: string }, a: PanelAction): PanelResult {
  const db = getDb();
  const now = new Date();
  const audit = (target: string, details?: string) =>
    writeAdminAudit({
      actorId: actor.id,
      actorUsername: actor.username,
      action: `valqauym_${a.action}`,
      target,
      details: details ?? null,
    });

  switch (a.action) {
    case "drop_create": {
      const startsAt = new Date(a.startsAt);
      if (Number.isNaN(startsAt.getTime())) return { ok: false, status: 400, error: "bad_starts_at" };
      const id = crypto.randomUUID();
      db.insert(dropNights)
        .values({
          id,
          publicId: makeDropPublicId(),
          title: a.title,
          slug: a.slug,
          shikimoriId: a.shikimoriId,
          episode: a.episode,
          startsAt,
          status: startsAt <= now ? "live" : "scheduled",
          createdBy: actor.id,
          community: VALQAUYM_COMMUNITY,
          valqauymReward: a.reward ?? null,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      const row = db.select().from(dropNights).where(eq(dropNights.id, id)).get()!;
      if (startsAt.getTime() - now.getTime() < 30 * 60 * 1000) ensureDropRoom(row);
      audit(id, `${a.title} @ ${startsAt.toISOString()}`);
      return { ok: true, id };
    }
    case "drop_reschedule": {
      const d = scopedDrop(a.dropId);
      if (!d || d.status !== "scheduled") return notFound;
      const startsAt = new Date(a.startsAt);
      if (Number.isNaN(startsAt.getTime()) || startsAt <= now) {
        return { ok: false, status: 400, error: "bad_starts_at" };
      }
      db.update(dropNights).set({ startsAt, updatedAt: now }).where(eq(dropNights.id, d.id)).run();
      audit(d.id, `${d.startsAt.toISOString()} -> ${startsAt.toISOString()}`);
      return { ok: true };
    }
    case "drop_cancel": {
      const d = scopedDrop(a.dropId);
      if (!d || (d.status !== "scheduled" && d.status !== "live")) return notFound;
      db.update(dropNights)
        .set({ status: "cancelled", updatedAt: now })
        .where(eq(dropNights.id, d.id))
        .run();
      audit(d.id);
      return { ok: true };
    }
    case "drop_reward": {
      const d = scopedDrop(a.dropId);
      if (!d) return notFound;
      db.update(dropNights)
        .set({ valqauymReward: a.reward, updatedAt: now })
        .where(eq(dropNights.id, d.id))
        .run();
      audit(d.id, String(a.reward));
      return { ok: true };
    }
    case "attendance_resend": {
      const d = scopedDrop(a.dropId);
      if (!d) return notFound;
      requeueAttendance(d.id, now);
      audit(d.id);
      return { ok: true };
    }
    case "room_create": {
      let code = makeRoomCode();
      for (let i = 0; i < 6 && db.select().from(rooms).where(eq(rooms.code, code)).get(); i++) {
        code = makeRoomCode();
      }
      db.insert(rooms)
        .values({
          id: crypto.randomUUID(),
          code,
          hostId: actor.id,
          hostName: actor.username,
          slug: a.slug,
          title: a.title,
          shikimoriId: a.shikimoriId,
          episode: a.episode,
          community: VALQAUYM_COMMUNITY,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      audit(code, a.title);
      return { ok: true, code, guestLink: absoluteUrl(`/room/${code}`) };
    }
    case "room_mute":
    case "room_kick": {
      const room = scopedRoom(a.code);
      if (!room) return notFound;
      const member = db
        .select()
        .from(roomMembers)
        .where(and(eq(roomMembers.roomId, room.id), eq(roomMembers.memberId, a.memberId)))
        .get();
      if (!member) return notFound;
      if (room.hostId && member.memberId === `u:${room.hostId}`) {
        return { ok: false, status: 400, error: "cannot_mute_host" };
      }
      const muted = db
        .select({ id: roomMutes.id })
        .from(roomMutes)
        .where(and(eq(roomMutes.roomId, room.id), eq(roomMutes.memberId, member.memberId)))
        .get();
      if (!muted) {
        db.insert(roomMutes)
          .values({
            id: crypto.randomUUID(),
            roomId: room.id,
            nickname: member.nickname,
            memberId: member.memberId,
            userId: member.userId,
            mutedBy: actor.id,
            createdAt: now,
          })
          .run();
      }
      // Kick = mute + drop from roster (rooms have no ban list yet).
      if (a.action === "room_kick") {
        db.delete(roomMembers).where(eq(roomMembers.id, member.id)).run();
      }
      bumpChatRevision(room);
      audit(room.code, `${member.nickname} (${member.memberId})`);
      return { ok: true };
    }
    case "room_close": {
      const room = scopedRoom(a.code);
      if (!room) return notFound;
      db.delete(rooms).where(eq(rooms.id, room.id)).run();
      audit(room.code, room.title);
      return { ok: true };
    }
    case "comment_hold": {
      const row = db
        .select({ c: comments, u: users })
        .from(comments)
        .innerJoin(users, eq(comments.userId, users.id))
        .where(eq(comments.id, a.commentId))
        .get();
      if (!row || !canHoldComment(valqauymView(row.u))) return notFound;
      if (!row.c.heldAt) {
        db.update(comments)
          .set({ heldAt: now, heldBy: actor.id })
          .where(eq(comments.id, row.c.id))
          .run();
        db.insert(commentReports)
          .values({
            id: crypto.randomUUID(),
            commentId: row.c.id,
            reporterId: actor.id,
            reason: "Val Qauym: скрыт до проверки модератором",
            status: "open",
            createdAt: now,
          })
          .run();
      }
      audit(row.c.id, `author=${row.u.username}`);
      return { ok: true };
    }
  }
}

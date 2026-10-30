import { desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import type { AdminStats, AdminUserRow, BanAuditRow } from "@/lib/admin/types";
import { hashPassword, validatePassword } from "@/lib/auth/password";
import { destroyAllSessions, getCurrentUser, isAdminUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  banAuditLog,
  commentReports,
  comments,
  rooms,
  sessions,
  users,
} from "@/lib/db/schema";
import { valqauymView } from "@/lib/valqauym/membership";
import { adminUsersPatchBodySchema, parseJsonBody } from "@/lib/validation";

export type { AdminUserRow };

function serializeUser(u: typeof users.$inferSelect): AdminUserRow {
  return {
    id: u.id,
    email: u.email,
    username: u.username,
    displayName: u.displayName,
    avatarUrl: u.avatarUrl,
    role: u.role,
    banned: Boolean(u.banned),
    commentsShadowBanned: Boolean(u.commentsShadowBanned),
    valqauymAdmin: valqauymView(u).admin,
    bannedAt: u.bannedAt ? u.bannedAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
  };
}

function serializeBanAudit(row: typeof banAuditLog.$inferSelect): BanAuditRow {
  return {
    id: row.id,
    actorId: row.actorId,
    actorUsername: row.actorUsername,
    targetId: row.targetId,
    targetUsername: row.targetUsername,
    action: row.action === "unban" ? "unban" : "ban",
    createdAt: row.createdAt.toISOString(),
  };
}

function countAdmins() {
  const db = getDb();
  const row = db
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.role, "admin"))
    .get();
  return Number(row?.n ?? 0);
}

async function requireStaffApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.canModerate) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function loadStats(): AdminStats {
  const db = getDb();
  const usersRow = db.select({ n: sql<number>`count(*)` }).from(users).get();
  const bannedRow = db
    .select({ n: sql<number>`count(*)` })
    .from(users)
    .where(eq(users.banned, true))
    .get();
  const roomsRow = db.select({ n: sql<number>`count(*)` }).from(rooms).get();
  const commentsRow = db.select({ n: sql<number>`count(*)` }).from(comments).get();
  const reportsRow = db
    .select({ n: sql<number>`count(*)` })
    .from(commentReports)
    .where(eq(commentReports.status, "open"))
    .get();
  return {
    users: Number(usersRow?.n ?? 0),
    banned: Number(bannedRow?.n ?? 0),
    rooms: Number(roomsRow?.n ?? 0),
    comments: Number(commentsRow?.n ?? 0),
    openReports: Number(reportsRow?.n ?? 0),
  };
}

export async function GET() {
  const gate = await requireStaffApi();
  if ("error" in gate) return gate.error;

  const db = getDb();
  const rows = db.select().from(users).orderBy(desc(users.createdAt)).all();
  const auditRows = db
    .select()
    .from(banAuditLog)
    .orderBy(desc(banAuditLog.createdAt))
    .limit(100)
    .all();

  return NextResponse.json({
    users: rows.map(serializeUser),
    banAudit: auditRows.map(serializeBanAudit),
    stats: loadStats(),
    meId: gate.user.id,
    canManageRoles: gate.user.isAdmin,
    canResetPasswords: gate.user.isAdmin,
  });
}

export async function PATCH(req: Request) {
  const gate = await requireStaffApi();
  if ("error" in gate) return gate.error;
  const admin = gate.user;

  const parsed = await parseJsonBody(req, adminUsersPatchBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const userId = body.userId;

  const db = getDb();
  const target = db.select().from(users).where(eq(users.id, userId)).get();
  if (!target) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const isSelf = target.id === admin.id;
  const targetIsAdmin = isAdminUser(target);
  const adminCount = countAdmins();
  const now = new Date();
  const updates: Partial<typeof users.$inferInsert> = { updatedAt: now };

  if (typeof body.banned === "boolean") {
    if (isSelf && body.banned) {
      return NextResponse.json(
        { error: "cannot_ban_self", message: "Нельзя заблокировать свой аккаунт" },
        { status: 400 },
      );
    }
    if (!admin.isAdmin && targetIsAdmin) {
      return NextResponse.json(
        { error: "forbidden", message: "Нельзя заблокировать администратора" },
        { status: 403 },
      );
    }
    if (body.banned && targetIsAdmin && adminCount <= 1) {
      return NextResponse.json(
        {
          error: "last_admin",
          message: "Нельзя заблокировать последнего администратора",
        },
        { status: 400 },
      );
    }
    updates.banned = body.banned;
    updates.bannedAt = body.banned ? now : null;
  }

  if (typeof body.commentsShadowBanned === "boolean") {
    updates.commentsShadowBanned = body.commentsShadowBanned;
  }

  if (body.role === "admin" || body.role === "moderator" || body.role === "user") {
    if (!admin.isAdmin) {
      return NextResponse.json(
        { error: "forbidden", message: "Только администратор может менять роли" },
        { status: 403 },
      );
    }
    if (body.role === "user" || body.role === "moderator") {
      if (isSelf) {
        return NextResponse.json(
          {
            error: "cannot_demote_self",
            message: "Нельзя снять админ-права с себя",
          },
          { status: 400 },
        );
      }
      if (targetIsAdmin && adminCount <= 1) {
        return NextResponse.json(
          {
            error: "last_admin",
            message: "Нельзя снять права у последнего администратора",
          },
          { status: 400 },
        );
      }
    }
    updates.role = body.role;
  }

  if (typeof body.password === "string") {
    // A1: password reset is admin-only. Moderators get 403.
    if (!admin.isAdmin) {
      return NextResponse.json(
        {
          error: "forbidden",
          message: "Только администратор может сбрасывать пароли",
        },
        { status: 403 },
      );
    }
    // Policy: admins cannot reset another admin's password via this panel
    // (self-service recovery / own account settings instead).
    if (targetIsAdmin && !isSelf) {
      return NextResponse.json(
        {
          error: "cannot_reset_admin_password",
          message: "Нельзя сбросить пароль другому администратору",
        },
        { status: 403 },
      );
    }
    const passwordError = validatePassword(body.password);
    if (passwordError) {
      return NextResponse.json({ error: "weak_password", message: passwordError }, { status: 400 });
    }
    updates.passwordHash = await hashPassword(body.password);
  }

  const hasChange =
    "banned" in updates ||
    "role" in updates ||
    "passwordHash" in updates;
  if (!hasChange) {
    return NextResponse.json({ error: "nothing_to_update" }, { status: 400 });
  }

  db.update(users).set(updates).where(eq(users.id, target.id)).run();

  if ("passwordHash" in updates) {
    destroyAllSessions(target.id);
    writeAdminAudit({
      actorId: admin.id,
      actorUsername: admin.username,
      action: "user_password_reset",
      target: target.username,
    });
  }

  let banAudit: BanAuditRow | undefined;
  if (typeof body.banned === "boolean" && body.banned !== Boolean(target.banned)) {
    const action = body.banned ? "ban" : "unban";
    const auditId = crypto.randomUUID();
    db.insert(banAuditLog)
      .values({
        id: auditId,
        actorId: admin.id,
        actorUsername: admin.username,
        targetId: target.id,
        targetUsername: target.username,
        action,
        createdAt: now,
      })
      .run();
    banAudit = serializeBanAudit({
      id: auditId,
      actorId: admin.id,
      actorUsername: admin.username,
      targetId: target.id,
      targetUsername: target.username,
      action,
      createdAt: now,
    });
    writeAdminAudit({
      actorId: admin.id,
      actorUsername: admin.username,
      action: body.banned ? "user_ban" : "user_unban",
      target: target.username,
    });
  }

  if ("role" in updates && updates.role && updates.role !== target.role) {
    writeAdminAudit({
      actorId: admin.id,
      actorUsername: admin.username,
      action: "user_role_change",
      target: target.username,
      details: `${target.role}->${updates.role}`,
    });
  }

  if (updates.banned === true) {
    db.delete(sessions).where(eq(sessions.userId, target.id)).run();
  }

  const refreshed = db.select().from(users).where(eq(users.id, target.id)).get()!;
  return NextResponse.json({
    ok: true,
    user: serializeUser(refreshed),
    ...(banAudit ? { banAudit } : {}),
  });
}

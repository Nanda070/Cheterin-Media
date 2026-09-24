import { and, eq, ne, sql } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { cache } from "react";
import { IMPERSONATE_COOKIE } from "@/lib/auth/impersonation";
import { notifyNewDeviceLogin } from "@/lib/auth/login-alerts";
import { getDb } from "@/lib/db";
import { sessions, users, type User } from "@/lib/db/schema";

export const SESSION_COOKIE = "chetmedia_session";
const SESSION_DAYS = 30;
/** Touch `sessions.last_seen_at` at most this often (reduces SQLite write amp). */
const LAST_SEEN_THROTTLE_MS = 10 * 60 * 1000;

export type AuthUser = User & {
  isAdmin: boolean;
  isModerator: boolean;
  canModerate: boolean;
  sessionId: string;
  /** True when an admin is viewing the site as another user (read-mostly). */
  impersonating?: boolean;
  realAdmin?: { id: string; username: string };
};

export function isAdminUser(user: Pick<User, "role"> | null | undefined): boolean {
  return user?.role === "admin";
}

export function isModeratorUser(user: Pick<User, "role"> | null | undefined): boolean {
  return user?.role === "moderator";
}

export function canModerateUser(user: Pick<User, "role"> | null | undefined): boolean {
  return isAdminUser(user) || isModeratorUser(user);
}

function newId() {
  return crypto.randomUUID();
}

export type SessionClientMeta = {
  userAgent?: string | null;
  ip?: string | null;
};

/** Read UA / IP from the incoming request (server actions & route handlers). */
export async function getRequestClientMeta(): Promise<SessionClientMeta> {
  try {
    const h = await headers();
    const userAgent = h.get("user-agent");
    const xf = h.get("x-forwarded-for");
    const ip =
      (xf ? xf.split(",")[0]?.trim() : null) ||
      h.get("x-real-ip") ||
      null;
    return { userAgent, ip };
  } catch {
    return {};
  }
}

export async function createSession(
  userId: string,
  meta?: SessionClientMeta,
) {
  const db = getDb();
  const id = newId();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  const client = meta ?? (await getRequestClientMeta());

  db.insert(sessions)
    .values({
      id,
      userId,
      expiresAt,
      createdAt: now,
      lastSeenAt: now,
      userAgent: client.userAgent?.slice(0, 512) || null,
      ip: client.ip?.slice(0, 64) || null,
    })
    .run();

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production" &&
      process.env.SITE_URL?.trim().toLowerCase().startsWith("https://") === true,
    path: "/",
    expires: expiresAt,
  });

  void notifyNewDeviceLogin({
    userId,
    userAgent: client.userAgent,
    ip: client.ip,
  }).catch(() => undefined);

  return id;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    getDb().delete(sessions).where(eq(sessions.id, token)).run();
    cookieStore.delete(SESSION_COOKIE);
  }
}

/** Delete all sessions for a user. Optionally keep one (usually the current cookie). */
export function destroyAllSessions(
  userId: string,
  opts?: { keepSessionId?: string },
) {
  const db = getDb();
  if (opts?.keepSessionId) {
    db.delete(sessions)
      .where(
        and(eq(sessions.userId, userId), ne(sessions.id, opts.keepSessionId)),
      )
      .run();
    return;
  }
  db.delete(sessions).where(eq(sessions.userId, userId)).run();
}

function toAuthUser(
  user: User,
  sessionId: string,
  extra?: Partial<Pick<AuthUser, "impersonating" | "realAdmin">>,
): AuthUser {
  const isAdmin = isAdminUser(user);
  const isModerator = isModeratorUser(user);
  return {
    ...user,
    isAdmin,
    isModerator,
    canModerate: isAdmin || isModerator,
    sessionId,
    ...extra,
  };
}

/** Real cookie session user — ignores read-only impersonation overlay. */
export const getActorUser = cache(async (): Promise<AuthUser | null> => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(SESSION_COOKIE)?.value;
    if (!token) return null;

    const db = getDb();
    const row = db
      .select({
        user: users,
        expiresAt: sessions.expiresAt,
        sessionId: sessions.id,
        lastSeenAt: sessions.lastSeenAt,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(eq(sessions.id, token))
      .get();

    if (!row) return null;
    if (row.expiresAt.getTime() < Date.now()) {
      db.delete(sessions).where(eq(sessions.id, row.sessionId)).run();
      return null;
    }

    if (row.user.banned) {
      db.delete(sessions).where(eq(sessions.userId, row.user.id)).run();
      try {
        cookieStore.delete(SESSION_COOKIE);
      } catch {
        /* ignore */
      }
      return null;
    }

    const now = Date.now();
    const lastSeenMs = row.lastSeenAt?.getTime() ?? 0;
    if (!lastSeenMs || now - lastSeenMs >= LAST_SEEN_THROTTLE_MS) {
      db.update(sessions)
        .set({ lastSeenAt: new Date(now) })
        .where(eq(sessions.id, row.sessionId))
        .run();
    }

    return toAuthUser(row.user, row.sessionId);
  } catch {
    return null;
  }
});

/**
 * Effective user for the request. When an admin has the impersonation cookie,
 * returns the target user (read-mostly) with `impersonating: true`.
 */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  const actor = await getActorUser();
  if (!actor) return null;
  if (!actor.isAdmin) return actor;

  try {
    const cookieStore = await cookies();
    const targetName = cookieStore.get(IMPERSONATE_COOKIE)?.value?.trim();
    if (!targetName) return actor;

    const target = getDb()
      .select()
      .from(users)
      .where(sql`lower(${users.username}) = ${targetName.toLowerCase()}`)
      .get();
    if (!target || target.banned || target.id === actor.id) return actor;

    return {
      ...toAuthUser(target, actor.sessionId),
      // Never inherit staff powers while viewing as another account.
      isAdmin: false,
      isModerator: false,
      canModerate: false,
      impersonating: true,
      realAdmin: { id: actor.id, username: actor.username },
    };
  } catch {
    return actor;
  }
});

/** Reject mutating actions while viewing as another user. */
export function assertNotImpersonating(user: AuthUser | null | undefined): boolean {
  return !user?.impersonating;
}

export type AuthGateOk<T> = { ok: true; user: T };
export type AuthGateFail = { ok: false; response: NextResponse };
export type AuthGate<T> = AuthGateOk<T> | AuthGateFail;

function authRequiredResponse() {
  return NextResponse.json({ error: "auth_required" }, { status: 401 });
}

function forbiddenImpersonationResponse() {
  return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
}

/**
 * Authenticated effective user (reads OK while impersonating).
 * Route handlers: `const gate = await requireUser(); if (!gate.ok) return gate.response;`
 */
export async function requireUser(): Promise<AuthGate<AuthUser>> {
  const user = await getCurrentUser();
  if (!user) return { ok: false, response: authRequiredResponse() };
  return { ok: true, user };
}

/**
 * Authenticated user allowed to mutate. Blocks read-only impersonation (403).
 * Prefer this on POST/PATCH/PUT/DELETE that write as the effective account.
 */
export async function requireMutableUser(): Promise<AuthGate<AuthUser>> {
  const gate = await requireUser();
  if (!gate.ok) return gate;
  if (gate.user.impersonating) {
    return { ok: false, response: forbiddenImpersonationResponse() };
  }
  return gate;
}

/**
 * Guest-tolerant mutable gate: null user OK, impersonating → 403.
 * Use when guests may act but admins must not mutate as the victim.
 */
export async function getMutableUserOrGuest(): Promise<AuthGate<AuthUser | null>> {
  const user = await getCurrentUser();
  if (user?.impersonating) {
    return { ok: false, response: forbiddenImpersonationResponse() };
  }
  return { ok: true, user };
}

/** Redirects to login (or home if signed in but not admin). Uses real actor. */
export async function requireAdmin(): Promise<AuthUser> {
  const user = await getActorUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.isAdmin) redirect("/");
  return user;
}

/** Moderators and admins — users / shorts / threads / moderation. Uses real actor. */
export async function requireAdminOrModerator(): Promise<AuthUser> {
  const user = await getActorUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.canModerate) redirect("/");
  return user;
}

/**
 * Real cookie session admin for API/admin mutations (ignores impersonation overlay).
 * Prefer over `getCurrentUser` + `!impersonating` on admin write paths.
 */
export async function requireActorAdmin(): Promise<AuthGate<AuthUser>> {
  const user = await getActorUser();
  if (!user) return { ok: false, response: authRequiredResponse() };
  if (!user.isAdmin) {
    return { ok: false, response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { ok: true, user };
}

/** Real actor who can moderate (admin or moderator). */
export async function requireActorModerator(): Promise<AuthGate<AuthUser>> {
  const user = await getActorUser();
  if (!user) return { ok: false, response: authRequiredResponse() };
  if (!user.canModerate) {
    return { ok: false, response: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { ok: true, user };
}

export type PublicUser = {
  id: string;
  email: string;
  username: string;
  displayName: string | null;
  role: string;
  isAdmin: boolean;
  isModerator: boolean;
  canModerate: boolean;
};

export function toPublicUser(user: User): PublicUser {
  const isAdmin = isAdminUser(user);
  const isModerator = isModeratorUser(user);
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isAdmin,
    isModerator,
    canModerate: isAdmin || isModerator,
  };
}

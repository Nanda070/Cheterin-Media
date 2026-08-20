import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/lib/db";
import { sessions, users, type User } from "@/lib/db/schema";

export const SESSION_COOKIE = "chetmedia_session";
const SESSION_DAYS = 30;

export type AuthUser = User & {
  isAdmin: boolean;
  isModerator: boolean;
  canModerate: boolean;
  canViewAdult: boolean;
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

export function canViewAdult(
  user: Pick<User, "role" | "adultContent"> | null | undefined,
): boolean {
  if (!user) return false;
  return isAdminUser(user) || Boolean(user.adultContent);
}

function newId() {
  return crypto.randomUUID();
}

export async function createSession(userId: string) {
  const db = getDb();
  const id = newId();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);

  db.insert(sessions)
    .values({ id, userId, expiresAt, createdAt: now })
    .run();

  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: expiresAt,
  });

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

/** Request-scoped memo — layout header + page both call this. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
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
      // Server Components cannot modify cookies — clear session only in actions/routes.
      try {
        cookieStore.delete(SESSION_COOKIE);
      } catch {
        /* ignore */
      }
      return null;
    }

    const isAdmin = isAdminUser(row.user);
    const isModerator = isModeratorUser(row.user);
    return {
      ...row.user,
      isAdmin,
      isModerator,
      canModerate: isAdmin || isModerator,
      canViewAdult: isAdmin || Boolean(row.user.adultContent),
    };
  } catch {
    // Static prerender (e.g. /_not-found) or unavailable/outdated DB — treat as logged out.
    return null;
  }
});

/** Redirects to login (or home if signed in but not admin). */
export async function requireAdmin(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.isAdmin) redirect("/");
  return user;
}

/** Moderators and admins — users / shorts / threads / moderation. */
export async function requireAdminOrModerator(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?next=/admin");
  if (!user.canModerate) redirect("/");
  return user;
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
  adultContent: boolean;
  canViewAdult: boolean;
};

export function toPublicUser(user: User): PublicUser {
  const isAdmin = isAdminUser(user);
  const isModerator = isModeratorUser(user);
  const adultContent = Boolean(user.adultContent);
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    displayName: user.displayName,
    role: user.role,
    isAdmin,
    isModerator,
    canModerate: isAdmin || isModerator,
    adultContent,
    canViewAdult: isAdmin || adultContent,
  };
}

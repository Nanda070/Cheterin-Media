import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { userFollows, users } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";
import { followBodySchema, parseJsonBody } from "@/lib/validation";

function findUserByUsername(db: ReturnType<typeof getDb>, username: string) {
  const needle = username.trim().toLowerCase();
  if (!needle) return null;
  const direct = db.select().from(users).where(eq(users.username, needle)).get();
  if (direct) return direct;
  return (
    db
      .select()
      .from(users)
      .all()
      .find((u) => u.username.toLowerCase() === needle) || null
  );
}

function userBrief(u: typeof users.$inferSelect) {
  return { id: u.id, username: u.username, displayName: u.displayName };
}

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const db = getDb();
  const checkUsername = new URL(req.url).searchParams.get("username")?.trim();

  // Single-target check for profile FollowButton
  if (checkUsername) {
    const target = findUserByUsername(db, checkUsername);
    if (!target) return NextResponse.json({ following: false });
    const row = db
      .select()
      .from(userFollows)
      .where(
        and(
          eq(userFollows.followerId, user.id),
          eq(userFollows.followingId, target.id),
        ),
      )
      .get();
    return NextResponse.json({ following: Boolean(row) });
  }

  const followingRows = db
    .select()
    .from(userFollows)
    .where(eq(userFollows.followerId, user.id))
    .all();

  const followerRows = db
    .select()
    .from(userFollows)
    .where(eq(userFollows.followingId, user.id))
    .all();

  const following = followingRows
    .map((r) => {
      const peer = db.select().from(users).where(eq(users.id, r.followingId)).get();
      return peer
        ? { id: r.id, user: userBrief(peer) }
        : null;
    })
    .filter(Boolean);

  const followers = followerRows
    .map((r) => {
      const peer = db.select().from(users).where(eq(users.id, r.followerId)).get();
      return peer
        ? { id: r.id, user: userBrief(peer) }
        : null;
    })
    .filter(Boolean);

  return NextResponse.json({
    following,
    followers,
    items: following,
  });
}

async function setFollow(req: Request, forceUnfollow: boolean) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "follows:post", WRITE_LIMIT.follows, user.id);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, followBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const username = (body.username || "").trim();
  if (!username) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const action =
    forceUnfollow || body.action === "unfollow" ? "unfollow" : "follow";
  const db = getDb();
  const targetUser = findUserByUsername(db, username);

  if (!targetUser || targetUser.id === user.id) {
    return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  }

  const existing = db
    .select()
    .from(userFollows)
    .where(
      and(eq(userFollows.followerId, user.id), eq(userFollows.followingId, targetUser.id)),
    )
    .get();

  if (action === "unfollow") {
    if (existing) {
      db.delete(userFollows).where(eq(userFollows.id, existing.id)).run();
    }
    return NextResponse.json({ ok: true, following: false });
  }

  if (existing) return NextResponse.json({ ok: true, following: true });

  db.insert(userFollows)
    .values({
      id: crypto.randomUUID(),
      followerId: user.id,
      followingId: targetUser.id,
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true, following: true });
}

export async function POST(req: Request) {
  return setFollow(req, false);
}

export async function DELETE(req: Request) {
  return setFollow(req, true);
}

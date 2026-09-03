import { and, desc, eq, or } from "drizzle-orm";
import { getDb } from "@/lib/db";
import {
  episodeProgress,
  friendships,
  userFollows,
  userLists,
  users,
} from "@/lib/db/schema";

export type ActivityVisibility = "private" | "friends" | "followers" | "public";

function normalizeVisibility(raw: string | null | undefined): ActivityVisibility {
  if (raw === "private" || raw === "friends" || raw === "followers" || raw === "public") {
    return raw;
  }
  return "friends";
}

function areFriends(a: string, b: string): boolean {
  const row = getDb()
    .select()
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
    .get();
  return Boolean(row);
}

function isFollowerOf(viewerId: string, targetId: string): boolean {
  return Boolean(
    getDb()
      .select()
      .from(userFollows)
      .where(
        and(eq(userFollows.followerId, viewerId), eq(userFollows.followingId, targetId)),
      )
      .get(),
  );
}

function canSeeByField(
  viewerId: string | null,
  target: { id: string },
  visibilityRaw: string | null | undefined,
): boolean {
  if (viewerId && viewerId === target.id) return true;
  const vis = normalizeVisibility(visibilityRaw);
  if (vis === "public") return true;
  if (!viewerId) return false;
  if (vis === "private") return false;
  if (vis === "friends") return areFriends(viewerId, target.id);
  if (vis === "followers") {
    return areFriends(viewerId, target.id) || isFollowerOf(viewerId, target.id);
  }
  return false;
}

/** Whether viewer may see target's watch activity. */
export function canSeeActivity(
  viewerId: string | null,
  target: { id: string; activityVisible?: string | null },
): boolean {
  return canSeeByField(viewerId, target, target.activityVisible);
}

/** Whether viewer may see target's list activity feed. */
export function canSeeListActivity(
  viewerId: string | null,
  target: { id: string; listActivityVisible?: string | null; activityVisible?: string | null },
): boolean {
  const field = target.listActivityVisible ?? target.activityVisible;
  return canSeeByField(viewerId, target, field);
}

export type FriendWatchItem = {
  userId: string;
  username: string;
  displayName: string | null;
  slug: string;
  title: string;
  poster: string | null;
  episode: number;
  seconds: number;
  updatedAt: Date;
  source: "progress" | "list";
};

/** Feed: activity from people I follow + accepted friends (privacy-filtered). */
export function getFriendsWatchingFeed(
  viewerId: string,
  limit = 40,
): FriendWatchItem[] {
  const db = getDb();

  const followRows = db
    .select({ id: userFollows.followingId })
    .from(userFollows)
    .where(eq(userFollows.followerId, viewerId))
    .all();

  const friendRows = db
    .select()
    .from(friendships)
    .where(
      and(
        eq(friendships.status, "accepted"),
        or(eq(friendships.requesterId, viewerId), eq(friendships.addresseeId, viewerId)),
      ),
    )
    .all();

  const peerIds = new Set<string>();
  for (const r of followRows) peerIds.add(r.id);
  for (const r of friendRows) {
    peerIds.add(r.requesterId === viewerId ? r.addresseeId : r.requesterId);
  }
  peerIds.delete(viewerId);

  const out: FriendWatchItem[] = [];

  for (const peerId of peerIds) {
    const peer = db.select().from(users).where(eq(users.id, peerId)).get();
    if (!peer || peer.banned) continue;
    if (!canSeeActivity(viewerId, peer)) continue;

    const progress = db
      .select()
      .from(episodeProgress)
      .where(eq(episodeProgress.userId, peerId))
      .orderBy(desc(episodeProgress.updatedAt))
      .limit(3)
      .all();

    for (const p of progress) {
      out.push({
        userId: peer.id,
        username: peer.username,
        displayName: peer.displayName,
        slug: p.slug,
        title: p.title,
        poster: p.poster,
        episode: p.episode,
        seconds: p.seconds,
        updatedAt: p.updatedAt,
        source: "progress",
      });
    }

    if (!progress.length) {
      const lists = db
        .select()
        .from(userLists)
        .where(
          and(eq(userLists.userId, peerId), eq(userLists.status, "watching")),
        )
        .orderBy(desc(userLists.updatedAt))
        .limit(2)
        .all();
      for (const l of lists) {
        out.push({
          userId: peer.id,
          username: peer.username,
          displayName: peer.displayName,
          slug: l.slug,
          title: l.title,
          poster: l.poster,
          episode: l.episodesWatched || 1,
          seconds: 0,
          updatedAt: l.updatedAt,
          source: "list",
        });
      }
    }
  }

  return out
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, limit);
}

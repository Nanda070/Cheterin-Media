import { and, count, desc, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { episodeProgress, userLists, users } from "@/lib/db/schema";
import {
  clientIpFromHeaders,
  consumeRateLimit,
  rateLimitHeaders,
  rateLimitKey,
} from "@/lib/http/rate-limit";
import { absoluteUrl } from "@/lib/site-url";
import { canSeeActivity } from "@/lib/social/activity";
import { handleByDiscord, type ByDiscordCard } from "@/lib/valqauym/by-discord";

export const dynamic = "force-dynamic";

/** «Смотрит сейчас» = progress touched within this window. */
const WATCHING_WINDOW_MS = 30 * 60 * 1000;
const RATE = { max: 120, windowMs: 60_000 } as const;

function lookup(discordId: string): ByDiscordCard | null {
  const db = getDb();
  const user = db.select().from(users).where(eq(users.discordId, discordId)).get();
  // Anonymous viewer: only fully public activity is shared with Val Qauym.
  if (!user || user.banned || !canSeeActivity(null, user)) return null;

  const latest = db
    .select()
    .from(episodeProgress)
    .where(
      and(
        eq(episodeProgress.userId, user.id),
        gt(episodeProgress.updatedAt, new Date(Date.now() - WATCHING_WINDOW_MS)),
      ),
    )
    .orderBy(desc(episodeProgress.updatedAt))
    .get();
  const watched = db
    .select({ n: count() })
    .from(userLists)
    .where(and(eq(userLists.userId, user.id), eq(userLists.status, "completed")))
    .get();

  return {
    watching: latest ? { title: latest.title, slug: latest.slug, episode: latest.episode } : null,
    watched_count: watched?.n ?? 0,
    profile_url: absoluteUrl(`/u/${encodeURIComponent(user.username)}`),
  };
}

export async function GET(req: Request, ctx: { params: Promise<{ discordId: string }> }) {
  const rl = await consumeRateLimit(
    rateLimitKey("valqauym-by-discord", "ip", clientIpFromHeaders(req)),
    RATE,
  );
  if (!rl.allowed) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: rateLimitHeaders(rl) });
  }
  const { discordId } = await ctx.params;
  const r = handleByDiscord(req.headers.get("x-api-key"), discordId, lookup);
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store" } });
}

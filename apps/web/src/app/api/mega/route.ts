import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, getMutableUserOrGuest } from "@/lib/auth/session";
import { listUserPasskeys } from "@/lib/auth/webauthn";
import { getDb } from "@/lib/db";
import {
  accountProfiles,
  clans,
  communityPolls,
  communityPollVotes,
  dropTournaments,
  finishSparks,
  scheduleDaySubs,
  stampCards,
  ratingSeasons,
  users,
  fanApiKeys,
  badEpisodeMarks,
} from "@/lib/db/schema";
import { randomBytes } from "node:crypto";
import { hashFanApiKey } from "@/lib/api/fan-key";
import { allowRateLimit, clientIpFromHeaders, rateLimitKey } from "@/lib/http/rate-limit";
import { parseSearchParams } from "@/lib/validation/http";
import {
  megaBadEpisodeSchema,
  megaFanKeyBodySchema,
  megaGetQuerySchema,
} from "@/lib/validation/public-api";
import { hashParentalPin, isValidParentalPinFormat } from "@/lib/auth/parental-pin";
import { currentSeasonId } from "@/lib/season-pass";

export const dynamic = "force-dynamic";

const MAX_FAN_KEYS_PER_USER = 10;

export async function GET(req: Request) {
  if (
    !(await allowRateLimit(
      rateLimitKey("mega", "get", "ip", clientIpFromHeaders(req)),
      { max: 120, windowMs: 60_000 },
    ))
  ) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "60" } });
  }
  const q = parseSearchParams(new URL(req.url), megaGetQuerySchema);
  if (!q.ok) return q.response;
  const kind = q.data.kind;
  const db = getDb();
  const user = await getCurrentUser();

  if (kind === "poll") {
    const poll = db
      .select()
      .from(communityPolls)
      .orderBy(desc(communityPolls.createdAt))
      .limit(1)
      .get();
    return NextResponse.json({
      poll: poll
        ? {
            id: poll.id,
            weekKey: poll.weekKey,
            title: poll.title,
            options: safeJson(poll.optionsJson),
            status: poll.status,
          }
        : null,
    });
  }

  if (kind === "leaderboard") {
    const seasonId = currentSeasonId();
    const rows = db
      .select({
        userId: ratingSeasons.userId,
        points: ratingSeasons.points,
        username: users.username,
        displayName: users.displayName,
      })
      .from(ratingSeasons)
      .leftJoin(users, eq(ratingSeasons.userId, users.id))
      .where(eq(ratingSeasons.seasonId, seasonId))
      .orderBy(desc(ratingSeasons.points))
      .limit(30)
      .all();
    return NextResponse.json({ seasonId, rows });
  }

  if (kind === "tournaments") {
    const rows = db
      .select()
      .from(dropTournaments)
      .orderBy(desc(dropTournaments.createdAt))
      .limit(20)
      .all();
    return NextResponse.json({
      tournaments: rows.map((t) => ({
        publicId: t.publicId,
        title: t.title,
        status: t.status,
        bracket: safeJson(t.bracketJson),
      })),
    });
  }

  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  if (kind === "me") {
    const profiles = db
      .select()
      .from(accountProfiles)
      .where(eq(accountProfiles.userId, user.id))
      .all();
    const stamps = db
      .select()
      .from(stampCards)
      .where(eq(stampCards.userId, user.id))
      .all();
    const subs = db
      .select()
      .from(scheduleDaySubs)
      .where(eq(scheduleDaySubs.userId, user.id))
      .all();
    const passkeys = listUserPasskeys(user.id);
    return NextResponse.json({
      profiles,
      stamps,
      scheduleDays: subs.map((s) => s.weekday),
      passkeys: passkeys.map((p) => ({
        id: p.id,
        deviceName: p.deviceName,
        createdAt: p.createdAt.toISOString(),
      })),
      prefs: {
        hideCompletedCatalog: user.hideCompletedCatalog,
        guestMode: user.guestMode,
        trafficCapGb: user.trafficCapGb,
        cdnPolicy: user.cdnPolicy,
        weeklyEpGoal: user.weeklyEpGoal,
        weeklyEpProgress: user.weeklyEpProgress,
        isPatron: user.isPatron,
        patronBadge: user.patronBadge,
        leaderboardOptIn: user.leaderboardOptIn,
        earnedTitles: safeJson(user.earnedTitles || "[]"),
        referralCode: user.referralCode,
        hasParentalPin: Boolean(user.parentalPinHash),
      },
    });
  }

  return NextResponse.json({ error: "unknown" }, { status: 400 });
}

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const action = String(body.action || "");
  const db = getDb();
  const now = new Date();

  if (action === "vote_poll") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const pollId = String(body.pollId || "");
    const optionSlug = String(body.optionSlug || "");
    if (!pollId || !optionSlug) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    try {
      db.insert(communityPollVotes)
        .values({
          id: crypto.randomUUID(),
          pollId,
          userId: user.id,
          optionSlug,
          createdAt: now,
        })
        .run();
    } catch {
      return NextResponse.json({ error: "already_voted" }, { status: 409 });
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "spark") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const toUserId = String(body.toUserId || "");
    const slug = String(body.slug || "");
    if (!toUserId || !slug) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    try {
      db.insert(finishSparks)
        .values({
          id: crypto.randomUUID(),
          toUserId,
          fromUserId: user.id,
          slug,
          title: String(body.title || "").slice(0, 120) || null,
          createdAt: now,
        })
        .run();
    } catch {
      /* already sparked */
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "bad_episode") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const be = megaBadEpisodeSchema.safeParse({
      slug: body.slug,
      episode: body.episode ?? 1,
      reason: typeof body.reason === "string" ? body.reason : undefined,
    });
    if (!be.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const { slug, episode } = be.data;
    try {
      db.insert(badEpisodeMarks)
        .values({
          id: crypto.randomUUID(),
          slug,
          episode,
          userId: user.id,
          reason: String(body.reason || "").slice(0, 200) || null,
          createdAt: now,
        })
        .run();
    } catch {
      /* dup */
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "schedule_sub") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const weekday = Number(body.weekday);
    if (!Number.isFinite(weekday) || weekday < 0 || weekday > 6) {
      return NextResponse.json({ error: "bad_request" }, { status: 400 });
    }
    if (body.unsubscribe) {
      db.delete(scheduleDaySubs)
        .where(
          and(eq(scheduleDaySubs.userId, user.id), eq(scheduleDaySubs.weekday, weekday)),
        )
        .run();
    } else {
      try {
        db.insert(scheduleDaySubs)
          .values({
            id: crypto.randomUUID(),
            userId: user.id,
            weekday,
            createdAt: now,
          })
          .run();
      } catch {
        /* exists */
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "save_prefs") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const patch: Record<string, unknown> = { updatedAt: now };
    if (typeof body.hideCompletedCatalog === "boolean") {
      patch.hideCompletedCatalog = body.hideCompletedCatalog;
    }
    if (typeof body.guestMode === "boolean") patch.guestMode = body.guestMode;
    if (body.trafficCapGb === null) patch.trafficCapGb = null;
    else if (typeof body.trafficCapGb === "number") patch.trafficCapGb = body.trafficCapGb;
    if (body.cdnPolicy === "save" || body.cdnPolicy === "quality") {
      patch.cdnPolicy = body.cdnPolicy;
    }
    if (typeof body.weeklyEpGoal === "number" || body.weeklyEpGoal === null) {
      patch.weeklyEpGoal = body.weeklyEpGoal;
    }
    if (typeof body.leaderboardOptIn === "boolean") {
      patch.leaderboardOptIn = body.leaderboardOptIn;
    }
    if (typeof body.parentalPin === "string") {
      const pin = body.parentalPin.trim();
      if (pin === "") patch.parentalPinHash = null;
      else if (isValidParentalPinFormat(pin)) {
        patch.parentalPinHash = await hashParentalPin(pin);
      }
    }
    if (!user.referralCode) {
      patch.referralCode = randomBytes(4).toString("hex");
    }
    db.update(users).set(patch).where(eq(users.id, user.id)).run();
    return NextResponse.json({ ok: true });
  }

  if (action === "add_profile") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const name = String(body.name || "Профиль").slice(0, 40);
    const kind = String(body.kind || "family").slice(0, 16);
    const id = crypto.randomUUID();
    db.insert(accountProfiles)
      .values({ id, userId: user.id, name, kind, avatarUrl: null, createdAt: now })
      .run();
    return NextResponse.json({ ok: true, id });
  }

  if (action === "create_clan") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const name = String(body.name || "").trim().slice(0, 40);
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9а-яё-]+/gi, "-")
      .slice(0, 40);
    if (!name) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const id = crypto.randomUUID();
    db.insert(clans)
      .values({
        id,
        name,
        slug: `${slug}-${id.slice(0, 4)}`,
        bio: String(body.bio || "").slice(0, 200) || null,
        memberIdsJson: JSON.stringify([user.id]),
        createdAt: now,
      })
      .run();
    db.update(users).set({ clanId: id, updatedAt: now }).where(eq(users.id, user.id)).run();
    return NextResponse.json({ ok: true, id });
  }

  if (action === "create_tournament") {
    if (!user?.canModerate) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const title = String(body.title || "Турнир Drop Night").slice(0, 120);
    const publicId = randomBytes(4).toString("hex");
    const entries = Array.isArray(body.entries) ? body.entries : [];
    db.insert(dropTournaments)
      .values({
        id: crypto.randomUUID(),
        publicId,
        title,
        bracketJson: JSON.stringify({ round1: entries, winner: null }),
        status: "open",
        dropNightId: null,
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .run();
    return NextResponse.json({ ok: true, publicId });
  }

  if (action === "fan_api_key") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    if (!(await allowRateLimit(rateLimitKey("mega", "fan-key", user.id), { max: 5, windowMs: 60 * 60_000 }))) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429, headers: { "Retry-After": "3600" } });
    }
    const fk = megaFanKeyBodySchema.safeParse(body);
    if (!fk.success) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const existing = db
      .select({ id: fanApiKeys.id })
      .from(fanApiKeys)
      .where(and(eq(fanApiKeys.userId, user.id), isNull(fanApiKeys.revokedAt)))
      .all();
    if (existing.length >= MAX_FAN_KEYS_PER_USER) {
      return NextResponse.json({ error: "key_limit_reached" }, { status: 409 });
    }
    const raw = `cm_${randomBytes(24).toString("hex")}`;
    const keyHash = hashFanApiKey(raw);
    db.insert(fanApiKeys)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        keyHash,
        label: fk.data.label || "fan",
        rateLimitPerMin: 60,
        createdAt: now,
        lastUsedAt: null,
      })
      .run();
    return NextResponse.json({ ok: true, apiKey: raw, once: true });
  }

  if (action === "earn_title") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    const titleId = String(body.titleId || "").slice(0, 40);
    let titles: string[] = [];
    try {
      titles = JSON.parse(user.earnedTitles || "[]") as string[];
    } catch {
      titles = [];
    }
    if (titleId && !titles.includes(titleId)) titles.push(titleId);
    db.update(users)
      .set({ earnedTitles: JSON.stringify(titles), updatedAt: now })
      .where(eq(users.id, user.id))
      .run();
    return NextResponse.json({ ok: true, titles });
  }

  if (action === "grant_stamp") {
    if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
    try {
      db.insert(stampCards)
        .values({
          id: crypto.randomUUID(),
          userId: user.id,
          stampId: String(body.stampId || "starter").slice(0, 40),
          rarity: String(body.rarity || "common").slice(0, 16),
          earnedAt: now,
        })
        .run();
    } catch {
      /* dup */
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "ensure_poll" && user?.isAdmin) {
    const weekKey = weekKeyNow();
    const existing = db
      .select()
      .from(communityPolls)
      .where(eq(communityPolls.weekKey, weekKey))
      .get();
    if (!existing) {
      db.insert(communityPolls)
        .values({
          id: crypto.randomUUID(),
          weekKey,
          title: "Тайтл недели",
          optionsJson: JSON.stringify(body.options || []),
          status: "open",
          createdAt: now,
        })
        .run();
    }
    return NextResponse.json({ ok: true, weekKey });
  }

  return NextResponse.json({ error: "unknown_action" }, { status: 400 });
}

function safeJson(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

function weekKeyNow() {
  const d = new Date();
  const onejan = new Date(d.getFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - onejan.getTime()) / 86400000 + onejan.getDay() + 1) / 7);
  return `${d.getFullYear()}-W${week}`;
}

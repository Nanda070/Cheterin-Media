import { and, eq, gt } from "drizzle-orm";
import { NextResponse } from "next/server";
import { anilibriaSlug } from "@/lib/anicli/client";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { vibeSessionMembers, vibeSessions } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

const MOODS: Record<string, string[]> = {
  cozy: ["повседневность", "романтика", "сёдзё", "музыка"],
  action: ["экшен", "сёнен", "боевые искусства", "меха"],
  dark: ["психологическое", "триллер", "ужасы", "детектив"],
  funny: ["комедия", "пародия", "гарем"],
  epic: ["фэнтези", "приключения", "драма"],
};

function pickForMood(mood: string) {
  const tags = MOODS[mood] || MOODS.action!;
  const snap = readCatalogSnapshot();
  const pool = (snap?.results || []).filter((card) => {
    const genres = (card.genres || []).map((g) => String(g).toLowerCase());
    return tags.some((t) => genres.some((g) => g.includes(t)));
  });
  const source = pool.length ? pool : snap?.results || [];
  if (!source.length) return null;
  const pick = source[Math.floor(Math.random() * source.length)]!;
  const slug =
    typeof pick.slug === "string" && pick.slug
      ? pick.slug
      : anilibriaSlug({
          id: pick.id,
          title: pick.title,
          title_en: pick.title_en,
        });
  return { slug, title: pick.title || pick.title_en || null };
}

function makeCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const upper = code.toUpperCase();
  const db = getDb();
  const session = db.select().from(vibeSessions).where(eq(vibeSessions.code, upper)).get();
  if (!session || session.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  const members = db
    .select()
    .from(vibeSessionMembers)
    .where(eq(vibeSessionMembers.sessionId, session.id))
    .all();
  return NextResponse.json({
    session: {
      code: session.code,
      mood: session.mood,
      resultSlug: session.resultSlug,
      resultTitle: session.resultTitle,
      expiresAt: session.expiresAt.toISOString(),
    },
    members: members.map((m) => ({
      id: m.id,
      displayLabel: m.displayLabel,
      moodVote: m.moodVote,
    })),
  });
}

export async function POST(
  req: Request,
  ctx: { params: Promise<{ code: string }> },
) {
  const { code } = await ctx.params;
  const upper = code.toUpperCase();
  let body: {
    action?: string;
    displayLabel?: string;
    mood?: string;
    moodVote?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const action = (body.action || "join").trim();
  const db = getDb();
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "vibe:code", WRITE_LIMIT.vibeCode, user?.id ?? null);
  if (limited) return limited;
  const now = new Date();

  if (action === "create") {
    const newCode = makeCode();
    const id = crypto.randomUUID();
    const expiresAt = new Date(now.getTime() + 2 * 60 * 60 * 1000);
    db.insert(vibeSessions)
      .values({
        id,
        code: newCode,
        hostUserId: user?.id || null,
        mood: body.mood || null,
        payloadJson: null,
        resultSlug: null,
        resultTitle: null,
        expiresAt,
        createdAt: now,
      })
      .run();
    const label = body.displayLabel?.trim() || user?.username || "Гость";
    db.insert(vibeSessionMembers)
      .values({
        id: crypto.randomUUID(),
        sessionId: id,
        userId: user?.id || null,
        displayLabel: label.slice(0, 40),
        moodVote: body.moodVote || body.mood || null,
        joinedAt: now,
      })
      .run();
    return NextResponse.json({ ok: true, code: newCode });
  }

  const session = db.select().from(vibeSessions).where(eq(vibeSessions.code, upper)).get();
  if (!session || session.expiresAt.getTime() < Date.now()) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  if (action === "join") {
    const label = body.displayLabel?.trim() || user?.username || "Гость";
    if (user?.id) {
      const existing = db
        .select()
        .from(vibeSessionMembers)
        .where(
          and(
            eq(vibeSessionMembers.sessionId, session.id),
            eq(vibeSessionMembers.userId, user.id),
          ),
        )
        .get();
      if (existing) {
        return NextResponse.json({ ok: true, code: upper, memberId: existing.id });
      }
    }
    const memberId = crypto.randomUUID();
    db.insert(vibeSessionMembers)
      .values({
        id: memberId,
        sessionId: session.id,
        userId: user?.id || null,
        displayLabel: label.slice(0, 40),
        moodVote: body.moodVote || null,
        joinedAt: now,
      })
      .run();
    return NextResponse.json({ ok: true, code: upper, memberId });
  }

  if (action === "vote") {
    const moodVote = (body.moodVote || body.mood || "").trim();
    if (!moodVote) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    if (user?.id) {
      const member = db
        .select()
        .from(vibeSessionMembers)
        .where(
          and(
            eq(vibeSessionMembers.sessionId, session.id),
            eq(vibeSessionMembers.userId, user.id),
          ),
        )
        .get();
      if (member) {
        db.update(vibeSessionMembers)
          .set({ moodVote })
          .where(eq(vibeSessionMembers.id, member.id))
          .run();
      }
    }
    const votes = db
      .select()
      .from(vibeSessionMembers)
      .where(
        and(
          eq(vibeSessionMembers.sessionId, session.id),
          gt(vibeSessionMembers.joinedAt, new Date(0)),
        ),
      )
      .all();
    const tally = new Map<string, number>();
    for (const v of votes) {
      const m = v.moodVote || "";
      if (!m) continue;
      tally.set(m, (tally.get(m) || 0) + 1);
    }
    const winner = [...tally.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || moodVote;
    db.update(vibeSessions)
      .set({ mood: winner })
      .where(eq(vibeSessions.id, session.id))
      .run();
    return NextResponse.json({ ok: true, mood: winner, tally: Object.fromEntries(tally) });
  }

  if (action === "resolve") {
    const mood = session.mood || body.mood || "action";
    const picked = pickForMood(mood);
    if (picked?.slug) {
      db.update(vibeSessions)
        .set({ resultSlug: picked.slug, resultTitle: picked.title, mood })
        .where(eq(vibeSessions.id, session.id))
        .run();
    }
    return NextResponse.json({ ok: true, ...picked, mood });
  }

  return NextResponse.json({ error: "bad_action" }, { status: 400 });
}

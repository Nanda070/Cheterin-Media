import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { animeSkipMarks, skipMarkVotes } from "@/lib/db/schema";

export async function GET(req: Request) {
  const params = new URL(req.url).searchParams;
  const shikimoriId = Number(params.get("shikimoriId"));
  if (!shikimoriId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const episodeRaw = params.get("episode");
  const episode =
    episodeRaw != null && episodeRaw !== "" ? Number(episodeRaw) : null;
  if (episodeRaw != null && episodeRaw !== "" && !Number.isFinite(episode)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  let row =
    episode != null
      ? db
          .select()
          .from(animeSkipMarks)
          .where(
            and(
              eq(animeSkipMarks.shikimoriId, shikimoriId),
              eq(animeSkipMarks.episode, episode),
            ),
          )
          .get()
      : null;

  if (!row) {
    row = db
      .select()
      .from(animeSkipMarks)
      .where(
        and(eq(animeSkipMarks.shikimoriId, shikimoriId), isNull(animeSkipMarks.episode)),
      )
      .get();
  }

  if (!row) {
    return NextResponse.json({
      shikimoriId,
      episode,
      openingEnd: null,
      endingStart: null,
    });
  }

  return NextResponse.json({
    shikimoriId: row.shikimoriId,
    episode: row.episode,
    openingEnd: row.openingEnd,
    endingStart: row.endingStart,
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as {
    shikimoriId?: number;
    episode?: number | null;
    openingEnd?: number | null;
    endingStart?: number | null;
  };

  if (!body.shikimoriId) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const episode =
    body.episode != null && Number.isFinite(body.episode) ? body.episode : null;
  const openingEnd =
    body.openingEnd != null && Number.isFinite(body.openingEnd) ? body.openingEnd : null;
  const endingStart =
    body.endingStart != null && Number.isFinite(body.endingStart)
      ? body.endingStart
      : null;

  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(animeSkipMarks)
    .where(
      and(
        eq(animeSkipMarks.shikimoriId, body.shikimoriId),
        episode == null
          ? isNull(animeSkipMarks.episode)
          : eq(animeSkipMarks.episode, episode),
      ),
    )
    .get();

  if (existing) {
    db.update(animeSkipMarks)
      .set({
        openingEnd,
        endingStart,
        createdBy: user.id,
      })
      .where(eq(animeSkipMarks.id, existing.id))
      .run();
  } else {
    db.insert(animeSkipMarks)
      .values({
        id: crypto.randomUUID(),
        shikimoriId: body.shikimoriId,
        episode,
        openingEnd,
        endingStart,
        createdBy: user.id,
        createdAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true });
}

/** Community vote for OP/ED timestamps — promotes to skip marks at ≥3 votes. */
export async function PUT(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  let body: {
    shikimoriId?: number;
    episode?: number | null;
    kind?: "opening_end" | "ending_start";
    seconds?: number;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (!body.shikimoriId || (body.kind !== "opening_end" && body.kind !== "ending_start")) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const seconds = Number(body.seconds);
  if (!Number.isFinite(seconds) || seconds < 1) {
    return NextResponse.json({ error: "bad_seconds" }, { status: 400 });
  }
  const episode =
    body.episode != null && Number.isFinite(body.episode) ? body.episode : null;
  const db = getDb();
  const bucket = Math.round(seconds / 2) * 2;
  try {
    db.insert(skipMarkVotes)
      .values({
        id: crypto.randomUUID(),
        shikimoriId: body.shikimoriId,
        episode,
        kind: body.kind,
        seconds: bucket,
        userId: user.id,
        createdAt: new Date(),
      })
      .run();
  } catch {
    /* unique vote already exists */
  }

  const votes = db
    .select()
    .from(skipMarkVotes)
    .where(
      and(
        eq(skipMarkVotes.shikimoriId, body.shikimoriId),
        eq(skipMarkVotes.kind, body.kind),
        episode == null ? isNull(skipMarkVotes.episode) : eq(skipMarkVotes.episode, episode),
      ),
    )
    .all();
  const counts = new Map<number, number>();
  for (const v of votes) counts.set(v.seconds, (counts.get(v.seconds) || 0) + 1);
  let best = bucket;
  let bestN = 0;
  for (const [sec, n] of counts) {
    if (n > bestN) {
      best = sec;
      bestN = n;
    }
  }
  if (bestN >= 3) {
    const existing = db
      .select()
      .from(animeSkipMarks)
      .where(
        and(
          eq(animeSkipMarks.shikimoriId, body.shikimoriId),
          episode == null
            ? isNull(animeSkipMarks.episode)
            : eq(animeSkipMarks.episode, episode),
        ),
      )
      .get();
    if (existing) {
      db.update(animeSkipMarks)
        .set({
          openingEnd: body.kind === "opening_end" ? best : existing.openingEnd,
          endingStart: body.kind === "ending_start" ? best : existing.endingStart,
        })
        .where(eq(animeSkipMarks.id, existing.id))
        .run();
    } else {
      db.insert(animeSkipMarks)
        .values({
          id: crypto.randomUUID(),
          shikimoriId: body.shikimoriId,
          episode,
          openingEnd: body.kind === "opening_end" ? best : null,
          endingStart: body.kind === "ending_start" ? best : null,
          createdBy: user.id,
          createdAt: new Date(),
        })
        .run();
    }
  }
  return NextResponse.json({ ok: true, votes: bestN, seconds: best });
}

import { and, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { animeSkipMarks } from "@/lib/db/schema";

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

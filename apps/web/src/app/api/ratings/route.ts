import { and, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { ratings } from "@/lib/db/schema";
import {
  parseJsonBody,
  parseSearchParams,
  ratingPostBodySchema,
  shikimoriIdQuerySchema,
} from "@/lib/validation";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

export async function GET(req: Request) {
  const q = parseSearchParams(req.url, shikimoriIdQuerySchema);
  if (!q.ok) return q.response;
  const { shikimoriId } = q.data;

  const db = getDb();
  const avg = db
    .select({
      avg: sql<number>`avg(${ratings.score})`,
      count: sql<number>`count(*)`,
    })
    .from(ratings)
    .where(eq(ratings.shikimoriId, shikimoriId))
    .get();

  const user = await getCurrentUser();
  let mine: number | null = null;
  if (user) {
    mine =
      db
        .select()
        .from(ratings)
        .where(and(eq(ratings.userId, user.id), eq(ratings.shikimoriId, shikimoriId)))
        .get()?.score ?? null;
  }

  return NextResponse.json({
    average: avg?.avg ? Number(avg.avg) : null,
    count: Number(avg?.count || 0),
    mine,
  });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "ratings:post", WRITE_LIMIT.ratings, user.id);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, ratingPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(ratings)
    .where(and(eq(ratings.userId, user.id), eq(ratings.shikimoriId, body.shikimoriId)))
    .get();

  if (existing) {
    db.update(ratings)
      .set({ score: body.score, updatedAt: now })
      .where(eq(ratings.id, existing.id))
      .run();
  } else {
    db.insert(ratings)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        shikimoriId: body.shikimoriId,
        score: body.score,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true });
}

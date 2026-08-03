import { and, desc, eq, lt, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
import { purgeExpiredShorts, shortsNotExpiredSql } from "@/lib/shorts/purge";
import { serializeShort } from "@/lib/shorts/serialize";

export async function GET(req: Request) {
  purgeExpiredShorts();

  const url = new URL(req.url);
  const limit = Math.min(30, Math.max(1, Number(url.searchParams.get("limit") || 12)));
  const cursor = url.searchParams.get("cursor"); // ISO publishedAt of last item
  const focus = url.searchParams.get("focus"); // publicId — pin to front if published

  const db = getDb();
  const conditions = [eq(shorts.status, "published"), shortsNotExpiredSql()];
  if (cursor) {
    const cursorDate = new Date(cursor);
    if (!Number.isNaN(cursorDate.getTime())) {
      conditions.push(lt(shorts.publishedAt, cursorDate));
    }
  }

  let focusRow = null;
  if (focus && !cursor) {
    focusRow = db
      .select()
      .from(shorts)
      .where(
        and(
          eq(shorts.publicId, focus),
          eq(shorts.status, "published"),
          shortsNotExpiredSql(),
        ),
      )
      .get();
  }

  const rows = db
    .select()
    .from(shorts)
    .where(and(...conditions))
    .orderBy(desc(shorts.publishedAt))
    .limit(limit)
    .all();

  const items = rows.map(serializeShort);
  if (focusRow) {
    const focusCard = serializeShort(focusRow);
    const without = items.filter((i) => i.publicId !== focusCard.publicId);
    items.length = 0;
    items.push(focusCard, ...without);
  }

  const nextCursor =
    rows.length === limit
      ? rows[rows.length - 1]!.publishedAt instanceof Date
        ? rows[rows.length - 1]!.publishedAt.toISOString()
        : new Date(rows[rows.length - 1]!.publishedAt as unknown as number).toISOString()
      : null;

  return NextResponse.json({
    items,
    nextCursor,
    totalPublished: Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(shorts)
        .where(and(eq(shorts.status, "published"), shortsNotExpiredSql()))
        .get()?.n ?? 0,
    ),
  });
}

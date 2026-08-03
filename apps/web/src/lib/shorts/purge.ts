import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";

/** Shorts older than this many days (by published_at / created_at) are removed. */
export const SHORTS_TTL_DAYS = 3;

export function shortsExpiryCutoff(now = new Date()): Date {
  return new Date(now.getTime() - SHORTS_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Hard-delete shorts older than {@link SHORTS_TTL_DAYS} days
 * (age = min(published_at, created_at)). Reports cascade via FK.
 */
export function purgeExpiredShorts(now = new Date()): { deleted: number } {
  const cutoffMs = shortsExpiryCutoff(now).getTime();
  const db = getDb();
  const result = db
    .delete(shorts)
    .where(sql`min(${shorts.publishedAt}, ${shorts.createdAt}) < ${cutoffMs}`)
    .run();
  return { deleted: Number(result.changes ?? 0) };
}

/** SQL fragment: row is still within TTL. */
export function shortsNotExpiredSql(now = new Date()) {
  const cutoffMs = shortsExpiryCutoff(now).getTime();
  return sql`min(${shorts.publishedAt}, ${shorts.createdAt}) >= ${cutoffMs}`;
}

import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";

/** Shorts older than this many days (by published_at / created_at) are removed. */
export const SHORTS_TTL_DAYS = 1;

export function shortsExpiryCutoff(now = new Date()): Date {
  return new Date(now.getTime() - SHORTS_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/**
 * Cutoff as Unix seconds — must match drizzle `integer(..., { mode: "timestamp" })`
 * which stores Date via Math.floor(ms / 1000). Comparing against ms would treat
 * every row as expired and wipe the table on purge-on-read.
 */
export function shortsExpiryCutoffSec(now = new Date()): number {
  return Math.floor(shortsExpiryCutoff(now).getTime() / 1000);
}

/**
 * Hard-delete shorts older than {@link SHORTS_TTL_DAYS} days
 * (age = min(published_at, created_at)). Reports cascade via FK.
 */
export function purgeExpiredShorts(now = new Date()): { deleted: number } {
  const cutoffSec = shortsExpiryCutoffSec(now);
  const db = getDb();
  const result = db
    .delete(shorts)
    .where(sql`min(${shorts.publishedAt}, ${shorts.createdAt}) < ${cutoffSec}`)
    .run();
  return { deleted: Number(result.changes ?? 0) };
}

/** SQL fragment: row is still within TTL. */
export function shortsNotExpiredSql(now = new Date()) {
  const cutoffSec = shortsExpiryCutoffSec(now);
  return sql`min(${shorts.publishedAt}, ${shorts.createdAt}) >= ${cutoffSec}`;
}

import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { searchHistory } from "@/lib/db/schema";
import { clampSearchQuery, isUsableSearchQuery } from "@/lib/search/rank";

const MAX_PER_USER = 20;

export function rememberSearchQuery(userId: string, query: string) {
  const q = clampSearchQuery(query);
  if (!isUsableSearchQuery(q)) return;
  const db = getDb();
  const existing = db
    .select()
    .from(searchHistory)
    .where(and(eq(searchHistory.userId, userId), eq(searchHistory.query, q)))
    .get();
  const now = new Date();
  if (existing) {
    db.update(searchHistory)
      .set({ createdAt: now })
      .where(eq(searchHistory.id, existing.id))
      .run();
    return;
  }
  db.insert(searchHistory)
    .values({
      id: crypto.randomUUID(),
      userId,
      query: q,
      createdAt: now,
    })
    .run();

  const all = db
    .select()
    .from(searchHistory)
    .where(eq(searchHistory.userId, userId))
    .orderBy(desc(searchHistory.createdAt))
    .all();
  for (const row of all.slice(MAX_PER_USER)) {
    db.delete(searchHistory).where(eq(searchHistory.id, row.id)).run();
  }
}

export function listSearchHistory(userId: string, limit = 10): string[] {
  return getDb()
    .select()
    .from(searchHistory)
    .where(eq(searchHistory.userId, userId))
    .orderBy(desc(searchHistory.createdAt))
    .limit(limit)
    .all()
    .map((r) => r.query);
}

export function clearSearchHistoryForUser(userId: string) {
  getDb().delete(searchHistory).where(eq(searchHistory.userId, userId)).run();
}

export function removeSearchHistoryQuery(userId: string, query: string) {
  const q = query.trim();
  if (!q) return;
  getDb()
    .delete(searchHistory)
    .where(and(eq(searchHistory.userId, userId), eq(searchHistory.query, q)))
    .run();
}

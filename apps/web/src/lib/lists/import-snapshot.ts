import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { listImportSnapshots, listImportUnmatched, userLists } from "@/lib/db/schema";

export type ImportSource = "anixart" | "csv" | "shikimori" | "shiki_xml" | "mal_xml";

export type ImportDiffSummary = {
  snapshotId: string;
  added: number;
  updated: number;
  unmatched: number;
  skipped: number;
};

type ListRowSnapshot = {
  shikimoriId: number;
  slug: string;
  title: string;
  poster: string | null;
  status: string;
  score: number | null;
  episodesWatched: number;
  episodeNotifications: boolean;
};

/** Snapshot current lists before an import. Returns snapshot id. */
export function snapshotUserListsBeforeImport(
  userId: string,
  source: ImportSource,
  label?: string,
): string {
  const db = getDb();
  const rows = db.select().from(userLists).where(eq(userLists.userId, userId)).all();
  const payload: ListRowSnapshot[] = rows.map((r) => ({
    shikimoriId: r.shikimoriId,
    slug: r.slug,
    title: r.title,
    poster: r.poster,
    status: r.status,
    score: r.score,
    episodesWatched: r.episodesWatched,
    episodeNotifications: Boolean(r.episodeNotifications),
  }));
  const id = crypto.randomUUID();
  db.insert(listImportSnapshots)
    .values({
      id,
      userId,
      source,
      label: label || `Импорт ${source}`,
      payloadJson: JSON.stringify(payload),
      createdAt: new Date(),
    })
    .run();
  return id;
}

export function recordUnmatchedTitles(
  userId: string,
  source: ImportSource,
  items: { rawTitle: string; status?: string | null; score?: number | null }[],
  snapshotId?: string | null,
) {
  if (!items.length) return;
  const db = getDb();
  const now = new Date();
  for (const item of items) {
    const title = item.rawTitle.trim();
    if (!title) continue;
    db.insert(listImportUnmatched)
      .values({
        id: crypto.randomUUID(),
        userId,
        snapshotId: snapshotId || null,
        source,
        rawTitle: title.slice(0, 240),
        status: item.status || null,
        score: item.score ?? null,
        matchState: "pending",
        matchedShikimoriId: null,
        matchedSlug: null,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
}

export function listImportSnapshotsForUser(userId: string, limit = 12) {
  return getDb()
    .select()
    .from(listImportSnapshots)
    .where(eq(listImportSnapshots.userId, userId))
    .orderBy(desc(listImportSnapshots.createdAt))
    .limit(limit)
    .all();
}

export function listPendingUnmatched(userId: string, limit = 40) {
  return getDb()
    .select()
    .from(listImportUnmatched)
    .where(
      and(eq(listImportUnmatched.userId, userId), eq(listImportUnmatched.matchState, "pending")),
    )
    .orderBy(desc(listImportUnmatched.createdAt))
    .limit(limit)
    .all();
}

/** Restore lists from a snapshot (replace all list rows for user). */
export function rollbackListImport(userId: string, snapshotId: string): { restored: number } {
  const db = getDb();
  const snap = db
    .select()
    .from(listImportSnapshots)
    .where(and(eq(listImportSnapshots.id, snapshotId), eq(listImportSnapshots.userId, userId)))
    .get();
  if (!snap) throw new Error("snapshot_not_found");

  let payload: ListRowSnapshot[] = [];
  try {
    payload = JSON.parse(snap.payloadJson) as ListRowSnapshot[];
    if (!Array.isArray(payload)) payload = [];
  } catch {
    throw new Error("bad_snapshot");
  }

  const now = new Date();
  db.delete(userLists).where(eq(userLists.userId, userId)).run();

  for (const row of payload) {
    db.insert(userLists)
      .values({
        id: crypto.randomUUID(),
        userId,
        shikimoriId: row.shikimoriId,
        slug: row.slug,
        title: row.title,
        poster: row.poster,
        status: row.status,
        score: row.score,
        episodesWatched: row.episodesWatched ?? 0,
        episodeNotifications: row.episodeNotifications !== false,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  return { restored: payload.length };
}

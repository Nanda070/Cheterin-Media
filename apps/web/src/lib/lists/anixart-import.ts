/**
 * Import Anixart bookmarks export (CSV / legacy TXT) into local user_lists.
 * Anixart has no public list API — users export from the app:
 * Profile → Settings → Data Management → Export bookmarks.
 */
import { and, eq } from "drizzle-orm";
import { anilibriaSlug } from "@/lib/anicli/client";
import { searchCatalogSnapshot } from "@/lib/catalog/search";
import type { CatalogSnapshotCard } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { userLists } from "@/lib/db/schema";
import {
  recordUnmatchedTitles,
  snapshotUserListsBeforeImport,
  type ImportDiffSummary,
} from "@/lib/lists/import-snapshot";
import { fuzzyTitleMatchRank } from "@/lib/search/fuzzy";

export type AnixartParsedRow = {
  titles: string[];
  status: string;
  score: number | null;
};

const STATUS_MAP: Record<string, string> = {
  смотрю: "watching",
  watching: "watching",
  "в планах": "planned",
  planned: "planned",
  просмотрено: "completed",
  completed: "completed",
  watched: "completed",
  брошено: "dropped",
  dropped: "dropped",
  пересматриваю: "rewatching",
  rewatching: "rewatching",
};

/** Anixart uses a 5-star scale; map to ChetMedia / Shikimori 1–10. */
const SCORE_MAP: Record<string, number> = {
  "5 из 5": 10,
  "4 из 5": 8,
  "3 из 5": 6,
  "2 из 5": 4,
  "1 из 5": 2,
  "0 из 5": 1,
};

const MISSING_TITLE = /^(не указан[оаы]?|\[удалено\]|дубль удалить)$/i;
const MIN_MATCH_RANK = 80;

function cleanTitle(value: string): string | null {
  const t = value.trim().replace(/^"+|"+$/g, "");
  if (!t || MISSING_TITLE.test(t)) return null;
  return t;
}

function mapStatus(raw: string): string | null {
  const key = raw.trim().toLowerCase();
  return STATUS_MAP[key] || null;
}

function mapScore(raw: string): number | null {
  const key = raw.trim();
  if (!key || /^не оценено$/i.test(key)) return null;
  if (SCORE_MAP[key] != null) return SCORE_MAP[key];
  const n = Number(key.replace(",", "."));
  if (Number.isFinite(n) && n >= 1 && n <= 5) return Math.round(n * 2);
  if (Number.isFinite(n) && n >= 1 && n <= 10) return Math.round(n);
  return null;
}

/** Minimal CSV row split (handles quotes). */
function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

function parseModernCsv(text: string): AnixartParsedRow[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];

  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const idx = (name: string) => header.findIndex((h) => h === name);
  const ru = idx("Русское название");
  const orig = idx("Оригинальное название");
  const alt = idx("Альтернативные названия");
  const status = idx("Статус просмотра");
  const score = idx("Моя оценка");
  if (status < 0 || (ru < 0 && orig < 0)) return [];

  const rows: AnixartParsedRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const statusRaw = cols[status] || "";
    const mapped = mapStatus(statusRaw);
    if (!mapped) continue;
    const titles: string[] = [];
    for (const iCol of [orig, ru]) {
      if (iCol < 0) continue;
      const t = cleanTitle(cols[iCol] || "");
      if (t) titles.push(t);
    }
    if (alt >= 0 && cols[alt]) {
      for (const part of cols[alt].split(",")) {
        const t = cleanTitle(part);
        if (t) titles.push(t);
      }
    }
    if (!titles.length) continue;
    rows.push({
      titles: [...new Set(titles)],
      status: mapped,
      score: mapScore(cols[score] || ""),
    });
  }
  return rows;
}

/** Legacy Anixart_Bookmarks.txt: slash-separated fields (community parsers). */
function parseLegacySlash(text: string): AnixartParsedRow[] {
  const rows: AnixartParsedRow[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || !trimmed.includes("/")) continue;
    const parts = trimmed.split("/");
    if (parts.length < 6) continue;
    const title = cleanTitle(parts[1] || "");
    const mapped = mapStatus(parts[5] || "");
    if (!title || !mapped) continue;
    rows.push({
      titles: [title],
      status: mapped,
      score: mapScore(parts[6] || ""),
    });
  }
  return rows;
}

export function parseAnixartExport(text: string): AnixartParsedRow[] {
  const normalized = text.replace(/^\uFEFF/, "");
  if (/Русское название|Статус просмотра|Оригинальное название/i.test(normalized)) {
    const csv = parseModernCsv(normalized);
    if (csv.length) return csv;
  }
  return parseLegacySlash(normalized);
}

function resolveShikimoriId(card: CatalogSnapshotCard): number | null {
  const sid = Number(
    (card as { shikimori_id?: unknown }).shikimori_id ?? card.id,
  );
  if (!Number.isFinite(sid) || sid <= 0) return null;
  // Prefer real Shikimori ids; skip provider-prefixed string ids that coerced poorly
  if (typeof card.id === "string" && /^(al|av|kd|ah|cl)/i.test(card.id)) {
    const explicit = Number((card as { shikimori_id?: unknown }).shikimori_id);
    if (!Number.isFinite(explicit) || explicit <= 0) return null;
    return Math.floor(explicit);
  }
  return Math.floor(sid);
}

function matchCatalogCard(titles: string[]): CatalogSnapshotCard | null {
  let best: { card: CatalogSnapshotCard; rank: number } | null = null;
  for (const title of titles) {
    if (title.length < 2) continue;
    const hits = searchCatalogSnapshot(title, 8);
    for (const card of hits) {
      const rank = fuzzyTitleMatchRank(title, [
        card.title,
        card.title_en,
        String((card as { title_original?: string }).title_original || ""),
      ]);
      if (!best || rank > best.rank) best = { card, rank };
    }
  }
  if (!best || best.rank < MIN_MATCH_RANK) return null;
  return best.card;
}

function cardSlug(card: CatalogSnapshotCard, shikimoriId: number): string {
  const existing = String((card as { slug?: string }).slug || "").trim();
  if (existing) return existing;
  const title = card.title || card.title_en || String(shikimoriId);
  try {
    return anilibriaSlug({
      id: card.id,
      title: card.title,
      title_en: card.title_en,
    });
  } catch {
    const base = title
      .toLowerCase()
      .replace(/[^a-z0-9а-яё]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 80);
    return `shiki-${shikimoriId}-${base || "anime"}`;
  }
}

export function importAnixartListsForUser(
  localUserId: string,
  exportText: string,
): ImportDiffSummary {
  const parsed = parseAnixartExport(exportText);
  if (!parsed.length) {
    throw new Error("empty_or_unrecognized");
  }

  const snapshotId = snapshotUserListsBeforeImport(localUserId, "anixart", "Anixart");
  const db = getDb();
  const now = new Date();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const unmatchedTitles: { rawTitle: string; status?: string; score?: number | null }[] = [];
  const seen = new Set<number>();

  for (const row of parsed) {
    const card = matchCatalogCard(row.titles);
    if (!card) {
      unmatchedTitles.push({
        rawTitle: row.titles[0] || "Без названия",
        status: row.status,
        score: row.score,
      });
      continue;
    }
    const shikimoriId = resolveShikimoriId(card);
    if (!shikimoriId) {
      skipped += 1;
      continue;
    }
    if (seen.has(shikimoriId)) {
      skipped += 1;
      continue;
    }
    seen.add(shikimoriId);

    const title =
      String(card.title || card.title_en || row.titles[0] || `Anime ${shikimoriId}`);
    const poster = card.poster ? String(card.poster) : null;
    const slug = cardSlug(card, shikimoriId);

    const existing = db
      .select()
      .from(userLists)
      .where(
        and(eq(userLists.userId, localUserId), eq(userLists.shikimoriId, shikimoriId)),
      )
      .get();

    if (existing) {
      db.update(userLists)
        .set({
          status: row.status,
          score: row.score != null && row.score > 0 ? row.score : existing.score,
          title,
          poster: poster || existing.poster,
          slug,
          updatedAt: now,
        })
        .where(eq(userLists.id, existing.id))
        .run();
      updated += 1;
    } else {
      db.insert(userLists)
        .values({
          id: crypto.randomUUID(),
          userId: localUserId,
          shikimoriId,
          slug,
          title,
          poster,
          status: row.status,
          score: row.score != null && row.score > 0 ? row.score : null,
          episodesWatched: 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      added += 1;
    }
  }

  recordUnmatchedTitles(localUserId, "anixart", unmatchedTitles, snapshotId);

  return {
    snapshotId,
    added,
    updated,
    unmatched: unmatchedTitles.length,
    skipped,
  };
}

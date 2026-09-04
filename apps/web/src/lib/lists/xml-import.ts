/**
 * Parse Shikimori XML / MyAnimeList XML list exports and upsert into user_lists.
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
  type ImportSource,
} from "@/lib/lists/import-snapshot";
import { fuzzyTitleMatchRank } from "@/lib/search/fuzzy";

type ParsedXmlRow = {
  titles: string[];
  shikimoriId: number | null;
  malId: number | null;
  status: string;
  score: number | null;
  episodesWatched: number;
};

const STATUS_MAP: Record<string, string> = {
  watching: "watching",
  planned: "planned",
  completed: "completed",
  dropped: "dropped",
  on_hold: "planned",
  rewatching: "rewatching",
  "1": "watching",
  "2": "completed",
  "3": "planned", // on-hold → planned
  "4": "dropped",
  "6": "planned", // plan to watch
};

const MIN_MATCH_RANK = 80;

function textBetween(xml: string, tag: string): string | null {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const m = re.exec(xml);
  if (!m) return null;
  return m[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .trim();
}

function mapStatus(raw: string | null): string | null {
  if (!raw) return null;
  const key = raw.trim().toLowerCase().replace(/\s+/g, "_");
  return STATUS_MAP[key] || STATUS_MAP[raw.trim()] || null;
}

function detectSource(xml: string): ImportSource {
  if (/myanimelist/i.test(xml) || /<anime>/i.test(xml) && /series_animedb_id/i.test(xml)) {
    return "mal_xml";
  }
  return "shiki_xml";
}

function parseMalBlocks(xml: string): ParsedXmlRow[] {
  const blocks = xml.match(/<anime>[\s\S]*?<\/anime>/gi) || [];
  const rows: ParsedXmlRow[] = [];
  for (const block of blocks) {
    const status = mapStatus(textBetween(block, "my_status"));
    if (!status) continue;
    const title = textBetween(block, "series_title") || textBetween(block, "series_title");
    const malRaw = textBetween(block, "series_animedb_id");
    const malId = malRaw ? Number(malRaw) : NaN;
    const scoreRaw = textBetween(block, "my_score");
    const scoreNum = scoreRaw ? Number(scoreRaw) : NaN;
    const epRaw = textBetween(block, "my_watched_episodes");
    const eps = epRaw ? Number(epRaw) : 0;
    rows.push({
      titles: title ? [title] : [],
      shikimoriId: null,
      malId: Number.isFinite(malId) && malId > 0 ? malId : null,
      status,
      score: Number.isFinite(scoreNum) && scoreNum > 0 ? Math.round(scoreNum) : null,
      episodesWatched: Number.isFinite(eps) && eps > 0 ? Math.floor(eps) : 0,
    });
  }
  return rows;
}

function parseShikiBlocks(xml: string): ParsedXmlRow[] {
  // Shikimori export often uses <user_rate> / <anime> or similar MAL-compatible shape.
  const userRates = xml.match(/<user_rate>[\s\S]*?<\/user_rate>/gi) || [];
  if (userRates.length) {
    const rows: ParsedXmlRow[] = [];
    for (const block of userRates) {
      const status = mapStatus(textBetween(block, "status"));
      if (!status) continue;
      const title =
        textBetween(block, "target_title") ||
        textBetween(block, "anime_title") ||
        textBetween(block, "name");
      const sidRaw = textBetween(block, "target_id") || textBetween(block, "anime_id");
      const sid = sidRaw ? Number(sidRaw) : NaN;
      const scoreRaw = textBetween(block, "score");
      const scoreNum = scoreRaw ? Number(scoreRaw) : NaN;
      const epRaw = textBetween(block, "episodes") || textBetween(block, "episodes_watched");
      const eps = epRaw ? Number(epRaw) : 0;
      rows.push({
        titles: title ? [title] : [],
        shikimoriId: Number.isFinite(sid) && sid > 0 ? Math.floor(sid) : null,
        malId: null,
        status,
        score: Number.isFinite(scoreNum) && scoreNum > 0 ? Math.round(scoreNum) : null,
        episodesWatched: Number.isFinite(eps) && eps > 0 ? Math.floor(eps) : 0,
      });
    }
    return rows;
  }
  // Fallback: treat as MAL-compatible anime blocks.
  return parseMalBlocks(xml);
}

export function parseListXml(xml: string): { source: ImportSource; rows: ParsedXmlRow[] } {
  const source = detectSource(xml);
  const rows = source === "mal_xml" ? parseMalBlocks(xml) : parseShikiBlocks(xml);
  return { source, rows };
}

function resolveShikimoriId(card: CatalogSnapshotCard): number | null {
  const sid = Number((card as { shikimori_id?: number }).shikimori_id ?? card.id);
  if (!Number.isFinite(sid) || sid <= 0) return null;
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

export function importXmlListsForUser(localUserId: string, xmlText: string): ImportDiffSummary {
  const { source, rows } = parseListXml(xmlText);
  if (!rows.length) throw new Error("empty_or_unrecognized");

  const snapshotId = snapshotUserListsBeforeImport(localUserId, source, `XML · ${source}`);
  const db = getDb();
  const now = new Date();
  let added = 0;
  let updated = 0;
  let skipped = 0;
  const unmatchedTitles: { rawTitle: string; status?: string; score?: number | null }[] = [];
  const seen = new Set<number>();

  for (const row of rows) {
    let shikimoriId = row.shikimoriId;
    let card: CatalogSnapshotCard | null = null;

    if (shikimoriId) {
      const hits = searchCatalogSnapshot(String(shikimoriId), 4);
      card =
        hits.find((c) => Number((c as { shikimori_id?: number }).shikimori_id || c.id) === shikimoriId) ||
        null;
    }
    if (!card && row.titles.length) {
      card = matchCatalogCard(row.titles);
      if (card) shikimoriId = resolveShikimoriId(card);
    }
    if (!card || !shikimoriId) {
      unmatchedTitles.push({
        rawTitle: row.titles[0] || (row.malId ? `MAL ${row.malId}` : "Без названия"),
        status: row.status,
        score: row.score,
      });
      continue;
    }
    if (seen.has(shikimoriId)) {
      skipped += 1;
      continue;
    }
    seen.add(shikimoriId);

    const title = String(card.title || card.title_en || row.titles[0] || `Anime ${shikimoriId}`);
    const poster = card.poster ? String(card.poster) : null;
    const slug = cardSlug(card, shikimoriId);

    const existing = db
      .select()
      .from(userLists)
      .where(and(eq(userLists.userId, localUserId), eq(userLists.shikimoriId, shikimoriId)))
      .get();

    if (existing) {
      db.update(userLists)
        .set({
          status: row.status,
          score: row.score != null && row.score > 0 ? row.score : existing.score,
          episodesWatched: Math.max(existing.episodesWatched, row.episodesWatched),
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
          episodesWatched: row.episodesWatched,
          createdAt: now,
          updatedAt: now,
        })
        .run();
      added += 1;
    }
  }

  recordUnmatchedTitles(localUserId, source, unmatchedTitles, snapshotId);

  return {
    snapshotId,
    added,
    updated,
    unmatched: unmatchedTitles.length,
    skipped,
  };
}

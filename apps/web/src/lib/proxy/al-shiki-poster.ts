import fs from "node:fs";
import path from "node:path";
import { fetchAnicliRelease } from "@/lib/anicli/client";
import { getSqlite } from "@/lib/db";
import {
  animePoster,
  fetchAnimeById,
  pickBestTitleMatch,
  searchAnime,
  type ShikimoriAnime,
} from "@/lib/shikimori/client";

/**
 * AniLibria release id → Shikimori poster URL, for the image relay when the
 * AniLibria origin stubs our datacenter IP. Pure AniLibria cards carry no
 * shikimori_id, so we resolve by title via the bridge + Shikimori search and
 * persist the answer (including "no match") to disk.
 */

const HIT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MISS_TTL_MS = 6 * 60 * 60 * 1000;
const MAX_ENTRIES = 20_000;

type Entry = { url: string | null; at: number };

const SHIKIMORI_IMG_HOST = process.env.NEXT_PUBLIC_SHIKIMORI_IMG_HOST || "shikimori.io";

function mapPath() {
  return path.join(process.cwd(), "data", "al-shiki-posters.json");
}

let memo: Map<string, Entry> | null = null;

function load(): Map<string, Entry> {
  if (memo) return memo;
  memo = new Map();
  try {
    const raw = JSON.parse(fs.readFileSync(mapPath(), "utf8")) as Record<string, Entry>;
    for (const [k, v] of Object.entries(raw)) {
      if (v && typeof v.at === "number") memo.set(k, v);
    }
  } catch {
    /* first run / unreadable — start empty */
  }
  return memo;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    const map = load();
    if (map.size > MAX_ENTRIES) {
      const oldest = [...map.entries()].sort((a, b) => a[1].at - b[1].at);
      for (const [k] of oldest.slice(0, map.size - MAX_ENTRIES)) map.delete(k);
    }
    try {
      const file = mapPath();
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(map)));
      fs.renameSync(tmp, file);
    } catch {
      /* best-effort */
    }
  }, 2000);
}

/** `/storage/releases/posters/8751/x.jpg` → `"8751"`. */
export function anilibriaReleaseIdFromPath(p: string): string | null {
  const m = p.match(/^\/storage\/releases\/posters\/(\d{1,9})\//);
  return m ? m[1]! : null;
}

function shikiHost(url: string): string {
  const abs = url.startsWith("//") ? `https:${url}` : url.startsWith("/") ? `https://${SHIKIMORI_IMG_HOST}${url}` : url;
  return abs.replace(/^https?:\/\/shikimori\.(?:one|io|me)(?=\/)/i, `https://${SHIKIMORI_IMG_HOST}`);
}

/** Real Shikimori/MAL id stored with list rows that use this AniLibria poster. */
function malIdFromLists(alId: string): string | null {
  try {
    const row = getSqlite()
      .prepare("SELECT shikimori_id AS id FROM user_lists WHERE poster LIKE ? AND shikimori_id > 0 LIMIT 1")
      .get(`%/storage/releases/posters/${alId}/%`) as { id?: number } | undefined;
    return row?.id ? String(row.id) : null;
  } catch {
    return null;
  }
}

function usablePoster(anime: ShikimoriAnime | null): string | null {
  const poster = anime ? animePoster(anime) : null;
  return poster && !/missing_/i.test(poster) ? shikiHost(poster) : null;
}

/** undefined = transient failure (bridge / Shikimori down) — don't remember it. */
async function resolve(alId: string): Promise<string | null | undefined> {
  let malId = malIdFromLists(alId);
  // Removed AniLibria releases are gone from the bridge, but list rows keep the id.
  const rel = malId ? null : (await fetchAnicliRelease(alId))?.release;
  if (!malId) {
    const fromBridge = rel?.shikimori_id != null ? String(rel.shikimori_id).trim() : "";
    if (/^\d+$/.test(fromBridge)) malId = fromBridge;
  }
  if (malId) {
    // New titles keep posters under /uploads/…, so ask the API instead of guessing /system/….
    const anime = await fetchAnimeById(malId);
    return anime ? usablePoster(anime) : undefined;
  }
  if (!rel) return undefined;

  // Russian first: AniLibria's English names are often localized, not romaji.
  const queries = [...new Set([rel.title, rel.title_en].map((t) => t?.trim()).filter(Boolean))] as string[];
  if (!queries.length) return null;
  let answered = false;
  for (const q of queries) {
    const rows = await searchAnime(q, 8).catch(() => []);
    if (rows.length) answered = true;
    const match = pickBestTitleMatch(rows, q);
    if (match) return usablePoster(match);
  }
  // searchAnime returns [] on errors / circuit open — don't remember that as "no match".
  return answered ? null : undefined;
}

const inflight = new Map<string, Promise<string | null>>();

/** Shikimori poster URL for an AniLibria release, or null. Never throws. */
export async function shikimoriPosterForAnilibria(alId: string): Promise<string | null> {
  const map = load();
  const hit = map.get(alId);
  if (hit && Date.now() - hit.at < (hit.url ? HIT_TTL_MS : MISS_TTL_MS)) return hit.url;

  const pending = inflight.get(alId);
  if (pending) return pending;

  const job = resolve(alId)
    .catch(() => undefined)
    .then((url) => {
      if (url === undefined) return null;
      map.set(alId, { url, at: Date.now() });
      scheduleSave();
      return url;
    })
    .finally(() => inflight.delete(alId));
  inflight.set(alId, job);
  return job;
}

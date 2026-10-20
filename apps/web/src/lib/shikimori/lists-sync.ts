/**
 * Shikimori list import via public API (username → anime rates).
 * Write-back via OAuth when SHIKIMORI_OAUTH_* env is configured.
 */
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { userLists, users } from "@/lib/db/schema";
import {
  getShikimoriAccessToken,
  shikimoriOAuthConfigured as isShikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";

export { isShikimoriOAuthConfigured as shikimoriOAuthConfigured };

const SHIKIMORI_REST = "https://shikimori.one/api";
const DEFAULT_UA =
  process.env.SHIKIMORI_USER_AGENT ||
  "ChetMedia/0.1 (local; https://chetmedia.com; support@chetmedia.com)";

const STATUS_MAP: Record<string, string> = {
  watching: "watching",
  planned: "planned",
  completed: "completed",
  dropped: "dropped",
  on_hold: "dropped",
  rewatching: "rewatching",
};

type ShikiRate = {
  id: number;
  status: string;
  score: number;
  episodes: number;
  anime?: {
    id: number;
    name: string;
    russian?: string | null;
    image?: { original?: string; preview?: string } | null;
    url?: string | null;
  } | null;
};

function posterUrl(path?: string | null) {
  if (!path) return null;
  if (path.startsWith("http")) return path;
  return `https://shikimori.one${path}`;
}

function slugFromAnime(anime: NonNullable<ShikiRate["anime"]>) {
  const title = (anime.russian || anime.name || String(anime.id))
    .toLowerCase()
    .replace(/[^a-z0-9а-яё]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `shiki-${anime.id}-${title || "anime"}`;
}

const REVERSE_STATUS: Record<string, string> = {
  watching: "watching",
  planned: "planned",
  completed: "completed",
  dropped: "dropped",
  rewatching: "rewatching",
};

async function findShikimoriRateId(
  accessToken: string,
  shikimoriUserId: number,
  animeId: number,
): Promise<number | null> {
  const res = await fetch(
    `${SHIKIMORI_REST}/v2/user_rates?user_id=${shikimoriUserId}&target_id=${animeId}&target_type=Anime`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": DEFAULT_UA,
      },
      signal: AbortSignal.timeout(8000),
    },
  );
  if (!res.ok) return null;
  const rows = (await res.json()) as Array<{ id?: number }>;
  const first = Array.isArray(rows) ? rows[0] : null;
  return typeof first?.id === "number" ? first.id : null;
}

/** Push a single list entry to Shikimori when OAuth is linked. */
export async function syncListEntryToShikimori(
  localUserId: string,
  entry: {
    shikimoriId: number;
    status: string;
    score?: number | null;
    episodesWatched?: number;
  },
): Promise<{ ok: boolean; reason?: string }> {
  if (!isShikimoriOAuthConfigured()) return { ok: false, reason: "oauth_not_configured" };
  const accessToken = await getShikimoriAccessToken(localUserId);
  if (!accessToken) return { ok: false, reason: "not_linked" };

  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, localUserId)).get();
  const shikimoriUserId = user?.shikimoriUserId;
  if (!shikimoriUserId) return { ok: false, reason: "no_shiki_user" };

  const status = REVERSE_STATUS[entry.status] || "planned";
  const body = {
    user_rate: {
      target_id: entry.shikimoriId,
      target_type: "Anime",
      status,
      score: entry.score && entry.score > 0 ? entry.score : 0,
      episodes: entry.episodesWatched || 0,
    },
  };

  const existingId = await findShikimoriRateId(accessToken, shikimoriUserId, entry.shikimoriId);
  const url = existingId
    ? `${SHIKIMORI_REST}/v2/user_rates/${existingId}`
    : `${SHIKIMORI_REST}/v2/user_rates`;
  const method = existingId ? "PUT" : "POST";

  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": DEFAULT_UA,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) return { ok: false, reason: `shiki_${res.status}` };
  return { ok: true };
}

/** Remove rate on Shikimori when local list entry deleted. */
export async function removeListEntryFromShikimori(
  localUserId: string,
  shikimoriId: number,
): Promise<void> {
  if (!isShikimoriOAuthConfigured()) return;
  const accessToken = await getShikimoriAccessToken(localUserId);
  if (!accessToken) return;

  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, localUserId)).get();
  const shikimoriUserId = user?.shikimoriUserId;
  if (!shikimoriUserId) return;

  const rateId = await findShikimoriRateId(accessToken, shikimoriUserId, shikimoriId);
  if (!rateId) return;

  await fetch(`${SHIKIMORI_REST}/v2/user_rates/${rateId}`, {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "User-Agent": DEFAULT_UA,
    },
    signal: AbortSignal.timeout(8000),
  }).catch(() => undefined);
}

export async function fetchShikimoriUserId(username: string): Promise<number | null> {
  const res = await fetch(
    `${SHIKIMORI_REST}/users/${encodeURIComponent(username)}`,
    {
      headers: { "User-Agent": DEFAULT_UA },
      signal: AbortSignal.timeout(8000),
      next: { revalidate: 0 },
    },
  );
  if (!res.ok) return null;
  const json = (await res.json()) as { id?: number };
  return typeof json.id === "number" ? json.id : null;
}

export async function fetchShikimoriAnimeRates(userId: number): Promise<ShikiRate[]> {
  const out: ShikiRate[] = [];
  let page = 1;
  while (page <= 20) {
    const res = await fetch(
      `${SHIKIMORI_REST}/v2/user_rates?user_id=${userId}&target_type=Anime&limit=100&page=${page}`,
      {
        headers: { "User-Agent": DEFAULT_UA },
        signal: AbortSignal.timeout(10000),
        next: { revalidate: 0 },
      },
    );
    if (!res.ok) break;
    const batch = (await res.json()) as ShikiRate[];
    if (!Array.isArray(batch) || !batch.length) break;
    out.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }
  return out;
}

/** Import public Shikimori rates into local user_lists (upsert by shikimoriId). */
export async function importShikimoriListsForUser(
  localUserId: string,
  shikimoriUsername: string,
): Promise<{ imported: number; skipped: number }> {
  const shikiUserId = await fetchShikimoriUserId(shikimoriUsername.trim());
  if (!shikiUserId) throw new Error("shikimori_user_not_found");

  const rates = await fetchShikimoriAnimeRates(shikiUserId);
  const db = getDb();
  let imported = 0;
  let skipped = 0;
  const now = new Date();

  for (const rate of rates) {
    const anime = rate.anime;
    if (!anime?.id) {
      skipped += 1;
      continue;
    }
    const status = STATUS_MAP[rate.status] || "planned";
    const poster =
      posterUrl(anime.image?.original) || posterUrl(anime.image?.preview);
    const title = anime.russian || anime.name || `Anime ${anime.id}`;
    const slug = slugFromAnime(anime);
    const existing = db
      .select()
      .from(userLists)
      .where(
        and(eq(userLists.userId, localUserId), eq(userLists.shikimoriId, anime.id)),
      )
      .get();

    if (existing) {
      db.update(userLists)
        .set({
          status,
          score: rate.score > 0 ? rate.score : existing.score,
          episodesWatched: rate.episodes || existing.episodesWatched,
          title,
          poster,
          slug,
          updatedAt: now,
        })
        .where(eq(userLists.id, existing.id))
        .run();
    } else {
      db.insert(userLists)
        .values({
          id: crypto.randomUUID(),
          userId: localUserId,
          shikimoriId: anime.id,
          slug,
          title,
          poster,
          status,
          score: rate.score > 0 ? rate.score : null,
          episodesWatched: rate.episodes || 0,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
    imported += 1;
  }

  return { imported, skipped };
}

/** Export local lists in a Shikimori-friendly JSON shape (manual upload / future OAuth). */
export function exportListsAsShikimoriJson(userId: string) {
  const rows = getDb()
    .select()
    .from(userLists)
    .where(eq(userLists.userId, userId))
    .orderBy(desc(userLists.updatedAt))
    .all();

  const reverse: Record<string, string> = {
    watching: "watching",
    planned: "planned",
    completed: "completed",
    dropped: "dropped",
    rewatching: "rewatching",
  };

  return {
    exportedAt: new Date().toISOString(),
    source: "chetmedia",
    note: isShikimoriOAuthConfigured()
      ? "OAuth linked — list changes sync to Shikimori"
      : "OAuth not configured (set SHIKIMORI_OAUTH_CLIENT_ID/SECRET for write sync)",
    rates: rows.map((r) => ({
      target_type: "Anime",
      target_id: r.shikimoriId,
      status: reverse[r.status] || "planned",
      score: r.score || 0,
      episodes: r.episodesWatched || 0,
      title: r.title,
      slug: r.slug,
    })),
  };
}

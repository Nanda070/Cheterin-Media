import { and, eq, inArray } from "drizzle-orm";
import {
  anilibriaSlug,
  fetchAnicliOngoing,
  fetchAnicliRelease,
  fetchUnifiedSearch,
  resolveEpisodeSources,
  type AnicliReleaseCard,
  type AnicliReleaseDetail,
  type AnicliResolve,
} from "@/lib/anicli/client";
import { getCatalogIndex } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { animeEpisodeCursors, userLists, users } from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";
import {
  sendExternalEpisodeNotification,
  shouldAdvanceEpisodeCursor,
} from "@/lib/notifications/external";
import {
  formatQuietContextLine,
  inboxPriorityForChannel,
  userBlocksImmediateNotify,
} from "@/lib/notify/quiet-hours";
import { absoluteUrl } from "@/lib/site-url";

function cursorKeyShiki(shikimoriId: number): string {
  return `shikimori:${shikimoriId}`;
}

function cursorKeyAnicli(cardId: number | string): string {
  return `anicli:${cardId}`;
}

function parsePositiveInt(value: unknown): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.trunc(n);
}

/**
 * Episodes actually present on AniLibria (ordinal list).
 * Never use declared season `episodes_total` — that stays 12/13/24 from day one
 * and permanently freezes the notify cursor.
 */
export function listedEpisodesAvailable(
  detail: AnicliReleaseDetail | null | undefined,
): number {
  if (!detail?.episodes?.length) return 0;
  let max = 0;
  for (const ep of detail.episodes) {
    const raw = ep.ordinal_raw ?? ep.ordinal;
    const n = typeof raw === "string" ? Number(String(raw).trim()) : Number(raw);
    if (Number.isFinite(n) && n > max) max = Math.floor(n);
  }
  return max;
}

/** Provider-proven span from /resolve (ordinal list preferred over declared total). */
export function availableFromResolve(resolved: AnicliResolve | null | undefined): number {
  if (!resolved) return 0;
  const fromList = (resolved.episodes_available || [])
    .map((n) => Number(n))
    .filter((n) => Number.isFinite(n) && n > 0);
  const maxList = fromList.length ? Math.max(...fromList) : 0;
  // Only trust episodes_total when we also have an ordinal list (avoids season-plan freeze).
  if (maxList > 0) return maxList;
  return 0;
}

function slugBase(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "anime"
  );
}

/** Stable watch slug — prefer Shikimori id so links survive provider slug churn. */
function watchSlug(card: AnicliReleaseCard, shikimoriId: number | null): string {
  const title = (card.title || card.title_en || "anime").trim();
  if (shikimoriId) return `${slugBase(title)}-${shikimoriId}`;
  return anilibriaSlug(card) || card.slug || String(card.id);
}

function shikimoriFromCard(card: AnicliReleaseCard): number | null {
  return parsePositiveInt(card.shikimori_id);
}

/** Map AniLibria ongoing id → shikimori via snapshot source_ids / al{id}. */
function shikimoriFromSnapshot(anilibriaId: number | string): number | null {
  const want = String(anilibriaId);
  const alPrefixed = want.startsWith("al") ? want.toLowerCase() : `al${want}`;
  for (const card of getCatalogIndex()) {
    const sid = parsePositiveInt(card.shikimori_id);
    if (!sid) continue;
    const id = String(card.id ?? "").toLowerCase();
    if (id === alPrefixed || id === want) return sid;
    const src = (card as { source_ids?: { anilibria?: unknown } }).source_ids
      ?.anilibria;
    if (src != null && String(src) === want) return sid;
  }
  return null;
}

async function shikimoriFromSearch(card: AnicliReleaseCard): Promise<number | null> {
  const q = (card.title_en || card.title || "").trim();
  if (!q) return null;
  try {
    const hits = await fetchUnifiedSearch(q, 8);
    const direct = hits.map(shikimoriFromCard).find((n) => n != null);
    if (direct) return direct;
    // Prefer hit whose AniLibria source id matches.
    for (const hit of hits) {
      const src = hit.source_ids?.anilibria;
      if (src != null && String(src) === String(card.id)) {
        const sid = shikimoriFromCard(hit);
        if (sid) return sid;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

async function resolveShikimoriId(
  card: AnicliReleaseCard,
  prevShiki: number | null | undefined,
): Promise<number | null> {
  return (
    shikimoriFromCard(card) ??
    (prevShiki && prevShiki > 0 ? prevShiki : null) ??
    shikimoriFromSnapshot(card.id) ??
    (await shikimoriFromSearch(card))
  );
}

type CursorRow = typeof animeEpisodeCursors.$inferSelect;

function loadCursor(key: string): CursorRow | undefined {
  return getDb()
    .select()
    .from(animeEpisodeCursors)
    .where(eq(animeEpisodeCursors.key, key))
    .get();
}

function upsertCursor(input: {
  key: string;
  shikimoriId: number | null;
  slug: string;
  title: string;
  poster: string | null;
  episodesKnown: number;
  now: Date;
}) {
  const db = getDb();
  const existing = loadCursor(input.key);
  if (!existing) {
    db.insert(animeEpisodeCursors)
      .values({
        key: input.key,
        shikimoriId: input.shikimoriId,
        slug: input.slug,
        title: input.title,
        poster: input.poster,
        episodesKnown: input.episodesKnown,
        updatedAt: input.now,
      })
      .run();
    return;
  }
  db.update(animeEpisodeCursors)
    .set({
      episodesKnown: input.episodesKnown,
      title: input.title,
      slug: input.slug,
      poster: input.poster ?? existing.poster,
      shikimoriId: input.shikimoriId ?? existing.shikimoriId,
      updatedAt: input.now,
    })
    .where(eq(animeEpisodeCursors.key, input.key))
    .run();
}

async function notifyWatchers(input: {
  shikimoriId: number;
  title: string;
  slug: string;
  episodes: number;
  poster: string | null;
}): Promise<{ notified: number; externalNotified: number; externalPending: boolean }> {
  const db = getDb();
  let notified = 0;
  let externalNotified = 0;
  let externalPending = false;

  const watchers = db
    .select({
      userId: userLists.userId,
      telegramId: users.telegramId,
      discordId: users.discordId,
      telegramEpisodeNotifications: users.telegramEpisodeNotifications,
      discordEpisodeNotifications: users.discordEpisodeNotifications,
      browserEpisodeNotifications: users.browserEpisodeNotifications,
      episodeNotifications: userLists.episodeNotifications,
      notifyMuted: users.notifyMuted,
      notifyDigestEnabled: users.notifyDigestEnabled,
      notifyQuietStartMin: users.notifyQuietStartMin,
      notifyQuietEndMin: users.notifyQuietEndMin,
      notifyChannelPriority: users.notifyChannelPriority,
    })
    .from(userLists)
    .innerJoin(users, eq(users.id, userLists.userId))
    .where(
      and(
        eq(userLists.shikimoriId, input.shikimoriId),
        eq(userLists.episodeNotifications, true),
        inArray(userLists.status, ["watching", "rewatching", "planned"]),
      ),
    )
    .all();

  const href = `/watch/${encodeURIComponent(input.slug)}/${input.episodes}`;
  const notifTitle = `Новая серия: ${input.title}`;
  const dedupeKey = `new_episode:${input.shikimoriId}:${input.episodes}`;

  for (const w of watchers) {
    const quietLine = formatQuietContextLine({
      notifyQuietStartMin: w.notifyQuietStartMin,
      notifyQuietEndMin: w.notifyQuietEndMin,
      episodeLabel: `серия ${input.episodes}`,
    });
    const body = quietLine || `Вышла серия ${input.episodes}`;
    const priority = inboxPriorityForChannel("inapp", w.notifyChannelPriority);
    // In-app dedupe via notifications.dedupe_key — safe to retry fanout without doubling bell.
    const id = createNotification({
      userId: w.userId,
      type: "new_episode",
      title: notifTitle,
      body,
      href,
      dedupeKey,
      channel: "inapp",
      priority,
    });
    if (id) notified += 1;
    const block = userBlocksImmediateNotify(w);
    // Quiet/mute/digest: do not hold the global episode cursor for deferred users.
    if (block.skip) continue;
    const message = `${notifTitle}\n${body}\n${absoluteUrl(href)}`;
    if (w.telegramEpisodeNotifications) {
      const tg = await sendExternalEpisodeNotification({
        channel: "telegram",
        userId: w.userId,
        recipientId: w.telegramId,
        dedupeKey,
        text: message,
        href: absoluteUrl(href),
      });
      if (tg.delivered) externalNotified += 1;
      if (tg.pending) externalPending = true;
    }
    if (w.discordEpisodeNotifications) {
      const dc = await sendExternalEpisodeNotification({
        channel: "discord",
        userId: w.userId,
        recipientId: w.discordId,
        dedupeKey,
        text: message,
        href: absoluteUrl(href),
      });
      if (dc.delivered) externalNotified += 1;
      if (dc.pending) externalPending = true;
    }
  }

  return { notified, externalNotified, externalPending };
}

async function advanceIfPlayable(input: {
  title: string;
  titleEn?: string | null;
  shikimoriId: number;
  anilibriaId?: number | string | null;
  episodes: number;
  prevEp: number;
}): Promise<boolean> {
  // Probe the new max episode; if a gap exists, still require the latest to be playable.
  try {
    const probed = await resolveEpisodeSources({
      title: input.title,
      titleEn: input.titleEn,
      episode: input.episodes,
      shikimoriId: input.shikimoriId,
      anilibriaId: input.anilibriaId,
    });
    return Boolean(probed.found && (probed.sources || []).length);
  } catch {
    return false;
  }
}

/**
 * Compare listed/playable episode counts to cursors; notify users watching those titles.
 * Idempotent via notifications.dedupe_key + cursor updates.
 * Soft: never throws to callers.
 */
export async function detectAndNotifyNewEpisodes(): Promise<{
  scanned: number;
  advanced: number;
  notified: number;
  externalNotified: number;
  healed: number;
}> {
  const ongoing = await loadOngoingCards();
  const db = getDb();
  const now = new Date();
  let advanced = 0;
  let notified = 0;
  let externalNotified = 0;
  let healed = 0;
  const seenShiki = new Set<number>();

  for (const card of ongoing) {
    const detail = await fetchAnicliRelease(card.id).catch(() => null);
    const available = listedEpisodesAvailable(detail);
    if (available <= 0) continue;

    const anicliKey = cursorKeyAnicli(card.id);
    const prevAnicli = loadCursor(anicliKey);
    const shikimoriId = await resolveShikimoriId(card, prevAnicli?.shikimoriId);
    const key = shikimoriId ? cursorKeyShiki(shikimoriId) : anicliKey;
    const prev = (shikimoriId ? loadCursor(key) : null) || prevAnicli;
    const prevEp = prev?.episodesKnown ?? 0;

    const title = (card.title || card.title_en || prev?.title || "Аниме").trim();
    const slug = watchSlug(card, shikimoriId);
    const poster = card.poster || prev?.poster || null;

    if (shikimoriId) seenShiki.add(shikimoriId);

    // Heal cursors inflated by season-plan episodes_total (12/13/24…).
    if (prev && available < prevEp) {
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
      healed += 1;
      continue;
    }

    if (!prev) {
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
      // Drop legacy anicli-only cursor once we have a shiki key.
      if (shikimoriId && prevAnicli && key !== anicliKey) {
        try {
          db.delete(animeEpisodeCursors)
            .where(eq(animeEpisodeCursors.key, anicliKey))
            .run();
        } catch {
          /* ignore */
        }
      }
      continue;
    }

    if (available <= prevEp) {
      if (
        prev.title !== title ||
        prev.slug !== slug ||
        (shikimoriId && prev.shikimoriId !== shikimoriId)
      ) {
        upsertCursor({
          key,
          shikimoriId: shikimoriId ?? prev.shikimoriId,
          slug,
          title,
          poster,
          episodesKnown: prevEp,
          now,
        });
      }
      continue;
    }

    if (!shikimoriId) {
      // Can detect advance but cannot match user lists without Shikimori id.
      upsertCursor({
        key,
        shikimoriId: null,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
      continue;
    }

    const playable = await advanceIfPlayable({
      title,
      titleEn: card.title_en,
      shikimoriId,
      anilibriaId: card.id,
      episodes: available,
      prevEp,
    });
    if (!playable) continue;

    // Fanout first; advance cursor only after Discord/TG settle (or permanent skip).
    // Transient 429/5xx leave the cursor put so the next cron retries external DMs.
    const sent = await notifyWatchers({
      shikimoriId,
      title,
      slug,
      episodes: available,
      poster,
    });
    notified += sent.notified;
    externalNotified += sent.externalNotified;
    if (shouldAdvanceEpisodeCursor(sent.externalPending)) {
      advanced += 1;
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
    }
  }

  // Gap-fill: subscribed titles not on AniLibria ongoing — probe via /resolve ordinals.
  const subscribed = db
    .select({
      shikimoriId: userLists.shikimoriId,
      title: userLists.title,
      slug: userLists.slug,
      poster: userLists.poster,
    })
    .from(userLists)
    .where(
      and(
        eq(userLists.episodeNotifications, true),
        inArray(userLists.status, ["watching", "rewatching", "planned"]),
      ),
    )
    .all();

  const byShiki = new Map<
    number,
    { title: string; slug: string; poster: string | null }
  >();
  for (const row of subscribed) {
    const sid = Number(row.shikimoriId);
    if (!Number.isFinite(sid) || sid <= 0 || seenShiki.has(sid)) continue;
    if (!byShiki.has(sid)) {
      byShiki.set(sid, {
        title: (row.title || "Аниме").trim(),
        slug: row.slug || `anime-${sid}`,
        poster: row.poster || null,
      });
    }
  }

  let gapChecked = 0;
  for (const [shikimoriId, meta] of byShiki) {
    if (gapChecked >= 60) break;
    gapChecked += 1;
    seenShiki.add(shikimoriId);

    const key = cursorKeyShiki(shikimoriId);
    const prev = loadCursor(key);
    const prevEp = prev?.episodesKnown ?? 0;
    const probeEp = Math.max(prevEp, 1);

    let resolved: AnicliResolve;
    try {
      resolved = await resolveEpisodeSources({
        title: meta.title,
        episode: probeEp,
        shikimoriId,
      });
    } catch {
      continue;
    }

    const available = availableFromResolve(resolved);
    if (available <= 0) continue;

    const title = meta.title;
    const slug = meta.slug.includes(String(shikimoriId))
      ? meta.slug
      : `${slugBase(title)}-${shikimoriId}`;
    const poster = meta.poster;

    if (!prev) {
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
      continue;
    }

    if (available < prevEp) {
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
      healed += 1;
      continue;
    }

    if (available <= prevEp) continue;

    const playable = await advanceIfPlayable({
      title,
      shikimoriId,
      episodes: available,
      prevEp,
    });
    if (!playable) continue;

    const sent = await notifyWatchers({
      shikimoriId,
      title,
      slug,
      episodes: available,
      poster,
    });
    notified += sent.notified;
    externalNotified += sent.externalNotified;
    if (shouldAdvanceEpisodeCursor(sent.externalPending)) {
      advanced += 1;
      upsertCursor({
        key,
        shikimoriId,
        slug,
        title,
        poster,
        episodesKnown: available,
        now,
      });
    }
  }

  return {
    scanned: ongoing.length,
    advanced,
    notified,
    externalNotified,
    healed,
  };
}

async function loadOngoingCards(): Promise<AnicliReleaseCard[]> {
  try {
    return await fetchAnicliOngoing();
  } catch {
    return [];
  }
}

import { and, eq, inArray } from "drizzle-orm";
import {
  anilibriaSlug,
  fetchAnicliOngoing,
  type AnicliReleaseCard,
} from "@/lib/anicli/client";
import { getCachedCatalogPage } from "@/lib/catalog/snapshot";
import { getDb } from "@/lib/db";
import { animeEpisodeCursors, userLists, users } from "@/lib/db/schema";
import { createNotification } from "@/lib/notifications/create";
import { sendExternalEpisodeNotification } from "@/lib/notifications/external";
import { absoluteUrl } from "@/lib/site-url";

function cursorKey(card: AnicliReleaseCard): string {
  const sid = card.shikimori_id != null ? Number(card.shikimori_id) : NaN;
  if (Number.isFinite(sid) && sid > 0) return `shikimori:${sid}`;
  return `anicli:${card.id}`;
}

function resolveShikimoriId(card: AnicliReleaseCard): number | null {
  const sid = card.shikimori_id != null ? Number(card.shikimori_id) : NaN;
  if (Number.isFinite(sid) && sid > 0) return sid;
  const id = Number(card.id);
  return Number.isFinite(id) && id > 0 ? id : null;
}

async function loadOngoingCards(): Promise<AnicliReleaseCard[]> {
  // Prefer disk snapshot — no bridge hit on cron ticks.
  const snap = getCachedCatalogPage({
    page: 1,
    limit: 48,
    maxAgeMs: 6 * 60 * 60 * 1000,
  });
  if (snap?.results?.length) {
    const fromSnap = snap.results.filter(
      (c) => c.is_ongoing || (Number(c.episodes_total) || 0) > 0,
    ) as AnicliReleaseCard[];
    if (fromSnap.length) return fromSnap;
  }
  try {
    return await fetchAnicliOngoing();
  } catch {
    return [];
  }
}

/**
 * Compare ongoing episode counts to cursors; notify users watching those titles.
 * Idempotent via notifications.dedupe_key + cursor updates.
 * Soft: never throws to callers. Prefers catalog snapshot (no bridge storm).
 */
export async function detectAndNotifyNewEpisodes(): Promise<{
  scanned: number;
  advanced: number;
  notified: number;
  externalNotified: number;
}> {
  const ongoing = await loadOngoingCards();
  const db = getDb();
  const now = new Date();
  let advanced = 0;
  let notified = 0;
  let externalNotified = 0;

  for (const card of ongoing) {
    const episodes = Number(card.episodes_total) || 0;
    if (episodes <= 0) continue;

    const key = cursorKey(card);
    const shikimoriId = resolveShikimoriId(card);
    const slug = anilibriaSlug(card) || card.slug || String(card.id);
    const title = (card.title || card.title_en || "Аниме").trim();

    const prev = db
      .select()
      .from(animeEpisodeCursors)
      .where(eq(animeEpisodeCursors.key, key))
      .get();

    const prevEp = prev?.episodesKnown ?? 0;

    if (!prev) {
      db.insert(animeEpisodeCursors)
        .values({
          key,
          shikimoriId,
          slug,
          title,
          poster: card.poster || null,
          episodesKnown: episodes,
          updatedAt: now,
        })
        .run();
      continue;
    }

    if (episodes <= prevEp) {
      if (prev.title !== title || prev.slug !== slug) {
        db.update(animeEpisodeCursors)
          .set({
            title,
            slug,
            poster: card.poster || prev.poster,
            shikimoriId: shikimoriId ?? prev.shikimoriId,
            updatedAt: now,
          })
          .where(eq(animeEpisodeCursors.key, key))
          .run();
      }
      continue;
    }

    advanced += 1;
    db.update(animeEpisodeCursors)
      .set({
        episodesKnown: episodes,
        title,
        slug,
        poster: card.poster || prev.poster,
        shikimoriId: shikimoriId ?? prev.shikimoriId,
        updatedAt: now,
      })
      .where(eq(animeEpisodeCursors.key, key))
      .run();

    if (!shikimoriId) continue;

    const watchers = db
      .select({
        userId: userLists.userId,
        telegramId: users.telegramId,
        discordId: users.discordId,
        telegramEpisodeNotifications: users.telegramEpisodeNotifications,
        discordEpisodeNotifications: users.discordEpisodeNotifications,
      })
      .from(userLists)
      .innerJoin(users, eq(users.id, userLists.userId))
      .where(
        and(
          eq(userLists.shikimoriId, shikimoriId),
          inArray(userLists.status, ["watching", "rewatching", "planned"]),
        ),
      )
      .all();

    const href = `/watch/${encodeURIComponent(slug)}/${episodes}`;
    const notifTitle = `Новая серия: ${title}`;
    const body = `Вышла серия ${episodes}`;
    const dedupeKey = `new_episode:${shikimoriId}:${episodes}`;
    const message = `🎬 ${notifTitle}\n${body}\n${absoluteUrl(href)}`;

    for (const w of watchers) {
      const id = createNotification({
        userId: w.userId,
        type: "new_episode",
        title: notifTitle,
        body,
        href,
        dedupeKey,
      });
      if (id) notified += 1;
      if (
        w.telegramEpisodeNotifications &&
        (await sendExternalEpisodeNotification({
          channel: "telegram",
          userId: w.userId,
          recipientId: w.telegramId,
          dedupeKey,
          text: message,
        }))
      ) {
        externalNotified += 1;
      }
      if (
        w.discordEpisodeNotifications &&
        (await sendExternalEpisodeNotification({
          channel: "discord",
          userId: w.userId,
          recipientId: w.discordId,
          dedupeKey,
          text: message,
        }))
      ) {
        externalNotified += 1;
      }
    }
  }

  return { scanned: ongoing.length, advanced, notified, externalNotified };
}

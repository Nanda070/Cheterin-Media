import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { shorts } from "@/lib/db/schema";
import { bindAnimeFromText } from "@/lib/shorts/binder";
import { generateShortPublicId } from "@/lib/shorts/ids";
import { purgeExpiredShorts } from "@/lib/shorts/purge";

type YtSearchItem = {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
  };
};

type YtVideoItem = {
  id?: string;
  contentDetails?: { duration?: string };
  snippet?: {
    title?: string;
    description?: string;
    channelId?: string;
    channelTitle?: string;
    tags?: string[];
    thumbnails?: { high?: { url?: string }; medium?: { url?: string } };
  };
};

export type CrawlShortsResult = {
  inserted: number;
  purged: number;
  queries: string[];
};

function parseIsoDuration(iso: string | undefined): number | null {
  if (!iso) return null;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return null;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  return h * 3600 + min * 60 + s;
}

async function ytGet<T>(apiKey: string, pathAndQuery: string): Promise<T> {
  const url = `https://www.googleapis.com/youtube/v3/${pathAndQuery}${
    pathAndQuery.includes("?") ? "&" : "?"
  }key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`YouTube API ${res.status}: ${body.slice(0, 200)}`);
  }
  return (await res.json()) as T;
}

export type CrawlShortsOptions = {
  apiKey?: string;
  queries?: string[];
  limit?: number;
  /** Skip YouTube fetch (still purges). */
  dryRun?: boolean;
  log?: (msg: string) => void;
};

/**
 * Purge expired shorts, then crawl YouTube Shorts into the local table.
 * Shared by CLI script and admin / cron API routes.
 */
export async function crawlShorts(
  opts: CrawlShortsOptions = {},
): Promise<CrawlShortsResult> {
  const log = opts.log ?? (() => {});
  const { deleted: purged } = purgeExpiredShorts();
  if (purged > 0) log(`Purged ${purged} expired shorts.`);

  const apiKey = (opts.apiKey ?? process.env.YOUTUBE_API_KEY ?? "").trim();
  if (!apiKey) {
    throw new Error("YOUTUBE_API_KEY is required");
  }

  const queries =
    opts.queries ??
    (process.env.SHORTS_QUERIES || "anime short|#anime|#аниме|аниме short")
      .split("|")
      .map((q) => q.trim())
      .filter(Boolean);

  const limit = Math.max(
    1,
    Math.min(50, opts.limit ?? Number(process.env.SHORTS_CRAWL_LIMIT || 30)),
  );

  if (opts.dryRun) {
    return { inserted: 0, purged, queries };
  }

  const db = getDb();
  let inserted = 0;
  const seenIds = new Set<string>();

  for (const q of queries) {
    if (inserted >= limit) break;
    log(`Search: ${q}`);
    const search = await ytGet<{ items?: YtSearchItem[] }>(
      apiKey,
      `search?part=snippet&type=video&videoDuration=short&maxResults=25&q=${encodeURIComponent(q)}`,
    );

    const ids = (search.items || [])
      .map((it) => it.id?.videoId)
      .filter((id): id is string => Boolean(id && !seenIds.has(id)));

    for (const id of ids) seenIds.add(id);
    if (!ids.length) continue;

    const details = await ytGet<{ items?: YtVideoItem[] }>(
      apiKey,
      `videos?part=snippet,contentDetails&id=${ids.map(encodeURIComponent).join(",")}`,
    );

    for (const item of details.items || []) {
      if (inserted >= limit) break;
      const externalId = item.id;
      if (!externalId) continue;

      const durationSec = parseIsoDuration(item.contentDetails?.duration);
      if (durationSec != null && durationSec > 60) continue;

      const existing = db
        .select({ id: shorts.id })
        .from(shorts)
        .where(eq(shorts.externalId, externalId))
        .get();
      if (existing) continue;

      const title = item.snippet?.title?.trim() || "Short";
      const description = item.snippet?.description || null;
      const tags = item.snippet?.tags || [];
      const thumb =
        item.snippet?.thumbnails?.high?.url ||
        item.snippet?.thumbnails?.medium?.url ||
        null;

      let bind = null;
      try {
        bind = await bindAnimeFromText({ title, description, tags });
      } catch (err) {
        log(`bind failed ${externalId}: ${String(err)}`);
      }

      const now = new Date();
      let publicId = generateShortPublicId();
      for (let i = 0; i < 5; i++) {
        const clash = db
          .select({ id: shorts.id })
          .from(shorts)
          .where(eq(shorts.publicId, publicId))
          .get();
        if (!clash) break;
        publicId = generateShortPublicId();
      }

      db.insert(shorts)
        .values({
          id: crypto.randomUUID(),
          publicId,
          platform: "youtube",
          externalId,
          title,
          description,
          thumbUrl: thumb,
          durationSec,
          tagsJson: tags.length ? JSON.stringify(tags) : null,
          channelId: item.snippet?.channelId || null,
          channelTitle: item.snippet?.channelTitle || null,
          shikimoriId: bind?.shikimoriId ?? null,
          animeSlug: bind?.animeSlug ?? null,
          animeTitle: bind?.animeTitle ?? null,
          matchScore: bind?.matchScore ?? null,
          status: "published",
          publishedAt: now,
          createdAt: now,
          updatedAt: now,
          disabledBy: null,
          disabledReason: null,
        })
        .run();

      inserted += 1;
      log(
        `+ ${publicId} ${externalId} ${title.slice(0, 50)}${bind ? ` → ${bind.animeTitle}` : ""}`,
      );
    }
  }

  log(`Done. Inserted ${inserted} shorts.`);
  return { inserted, purged, queries };
}

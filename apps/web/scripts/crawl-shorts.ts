/**
 * Crawl YouTube Shorts into the local shorts table (auto-publish).
 *
 * Usage (from apps/web):
 *   npx tsx scripts/crawl-shorts.ts
 *
 * Env:
 *   YOUTUBE_API_KEY=...
 *   SHORTS_QUERIES=anime|#anime|#аниме|аниме short   (pipe-separated)
 *   SHORTS_CRAWL_LIMIT=30
 *
 * Cron example (every 30 min):
 *   cd /path/to/apps/web && npx tsx scripts/crawl-shorts.ts
 *   Schedule with crontab: every half hour (star-slash-30 * * * *).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { eq } from "drizzle-orm";
import { getDb } from "../src/lib/db";
import { shorts } from "../src/lib/db/schema";
import { bindAnimeFromText } from "../src/lib/shorts/binder";
import { generateShortPublicId } from "../src/lib/shorts/ids";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

function loadEnvFile(filePath: string) {
  if (!fs.existsSync(filePath)) return;
  const text = fs.readFileSync(filePath, "utf8");
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx < 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    let val = trimmed.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

loadEnvFile(path.join(webRoot, ".env.local"));
loadEnvFile(path.join(webRoot, ".env"));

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

async function main() {
  const apiKey = (process.env.YOUTUBE_API_KEY || "").trim();
  if (!apiKey) {
    console.error("YOUTUBE_API_KEY is required");
    process.exit(1);
  }

  const queries = (process.env.SHORTS_QUERIES || "anime short|#anime|#аниме|аниме short")
    .split("|")
    .map((q) => q.trim())
    .filter(Boolean);
  const limit = Math.max(1, Math.min(50, Number(process.env.SHORTS_CRAWL_LIMIT || 30)));

  const db = getDb();
  let inserted = 0;
  const seenIds = new Set<string>();

  for (const q of queries) {
    if (inserted >= limit) break;
    console.log(`Search: ${q}`);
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
        console.warn("bind failed", externalId, err);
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
      console.log(
        `+ ${publicId} ${externalId} ${title.slice(0, 50)}${bind ? ` → ${bind.animeTitle}` : ""}`,
      );
    }
  }

  console.log(`Done. Inserted ${inserted} shorts.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

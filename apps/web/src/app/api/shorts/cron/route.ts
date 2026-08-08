import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { processJobQueue } from "@/lib/jobs/queue";
import { detectAndNotifyNewEpisodes } from "@/lib/notifications/new-episodes";
import { crawlShorts } from "@/lib/shorts/crawl";
import { purgeExpiredShorts } from "@/lib/shorts/purge";
import {
  isShortsCrawlDue,
  markShortsCrawlRanToday,
  mskClock,
  mskDateString,
} from "@/lib/shorts/settings";

/** Throttle in-process episode scans (snapshot-backed; still avoids busy loops). */
let lastEpisodeScanAt = 0;
const EPISODE_SCAN_EVERY_MS = 15 * 60 * 1000;

/**
 * Lightweight cron tick for shorts:
 * - Always purges shorts older than 24 hours (1 day)
 * - If MSK schedule is due and not yet run today → crawl
 *
 * Auth: Authorization: Bearer $CRON_SECRET  OR  admin session.
 *
 * systemd / crontab example (every minute):
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" \
 *     http://127.0.0.1:3000/api/shorts/cron
 */
function authorizeCron(req: Request): boolean {
  const secret = (process.env.CRON_SECRET || "").trim();
  if (secret) {
    const header = req.headers.get("authorization") || "";
    const bearer = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
    const alt = req.headers.get("x-cron-secret")?.trim() || "";
    if (bearer === secret || alt === secret) return true;
  }
  return false;
}

async function handleTick(req: Request) {
  const cronOk = authorizeCron(req);
  if (!cronOk) {
    const user = await getCurrentUser();
    if (!user?.isAdmin) {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
  }

  const now = new Date();
  const jobs = await processJobQueue(2);
  const { deleted: purged } = purgeExpiredShorts(now);

  let crawled = false;
  let inserted = 0;
  let crawlError: string | null = null;
  let episodeNotify: { scanned: number; advanced: number; notified: number } | null =
    null;

  if (isShortsCrawlDue(now)) {
    try {
      const result = await crawlShorts();
      inserted = result.inserted;
      // crawlShorts already purged; use cumulative from this tick's first purge + crawl's purge
      crawled = true;
      markShortsCrawlRanToday(now);
    } catch (err) {
      crawlError = err instanceof Error ? err.message : "crawl_failed";
    }
  }

  // Snapshot-first episode notifications — at most every 15 minutes.
  if (Date.now() - lastEpisodeScanAt >= EPISODE_SCAN_EVERY_MS) {
    lastEpisodeScanAt = Date.now();
    try {
      episodeNotify = await detectAndNotifyNewEpisodes();
    } catch {
      episodeNotify = null;
    }
  }

  const clock = mskClock(now);
  return NextResponse.json({
    ok: !crawlError,
    mskDate: mskDateString(now),
    mskTime: `${String(clock.hour).padStart(2, "0")}:${String(clock.minute).padStart(2, "0")}`,
    jobs,
    purged,
    crawled,
    inserted,
    episodeNotify,
    error: crawlError,
  });
}

export async function GET(req: Request) {
  return handleTick(req);
}

export async function POST(req: Request) {
  return handleTick(req);
}

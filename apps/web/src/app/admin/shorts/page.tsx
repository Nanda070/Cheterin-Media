import { desc, eq, sql } from "drizzle-orm";
import { AdminNav } from "@/components/admin-nav";
import { AdminShortsPanel } from "@/components/admin-shorts-panel";
import type {
  AdminShortReport,
  AdminShortRow,
  AdminShortsSettings,
} from "@/lib/admin/types";
import { requireAdminOrModerator } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { shortReports, shorts } from "@/lib/db/schema";
import { getShortsCrawlSettings } from "@/lib/shorts/settings";

export const dynamic = "force-dynamic";

function toIso(d: Date | number) {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

export default async function AdminShortsPage() {
  const admin = await requireAdminOrModerator();
  const db = getDb();

  const rows = db.select().from(shorts).orderBy(desc(shorts.publishedAt)).limit(500).all();
  const reportCounts = db
    .select({
      shortId: shortReports.shortId,
      n: sql<number>`count(*)`,
    })
    .from(shortReports)
    .where(eq(shortReports.status, "open"))
    .groupBy(shortReports.shortId)
    .all();
  const countMap = new Map(reportCounts.map((r) => [r.shortId, Number(r.n)]));

  const items: AdminShortRow[] = rows
    .filter((r) => r.status !== "deleted")
    .map((r) => ({
      id: r.id,
      publicId: r.publicId,
      platform: r.platform,
      externalId: r.externalId,
      title: r.title,
      thumbUrl: r.thumbUrl,
      durationSec: r.durationSec,
      channelTitle: r.channelTitle,
      shikimoriId: r.shikimoriId,
      animeSlug: r.animeSlug,
      animeTitle: r.animeTitle,
      matchScore: r.matchScore,
      status: r.status,
      publishedAt: toIso(r.publishedAt),
      openReports: countMap.get(r.id) || 0,
    }));

  const initialReports: AdminShortReport[] = db
    .select()
    .from(shortReports)
    .where(eq(shortReports.status, "open"))
    .orderBy(desc(shortReports.createdAt))
    .limit(100)
    .all()
    .map((r) => ({
      id: r.id,
      shortId: r.shortId,
      publicId: r.publicId,
      reason: r.reason,
      status: r.status,
      createdAt: toIso(r.createdAt),
      reporterUserId: r.reporterUserId,
    }));

  const initialSettings: AdminShortsSettings = getShortsCrawlSettings();

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold text-[var(--fg)]">
        | Админ
      </h1>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Шортс · @{admin.username}
      </p>
      <AdminNav active="shorts" role={admin.isAdmin ? "admin" : "moderator"} />
      <AdminShortsPanel
        initialItems={items}
        initialReports={initialReports}
        initialSettings={initialSettings}
      />
    </main>
  );
}

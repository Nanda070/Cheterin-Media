import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import type { AdminShortReport, AdminShortRow } from "@/lib/admin/types";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { shortReports, shorts } from "@/lib/db/schema";
import { animeSlug, animeTitle, fetchAnimeById } from "@/lib/shikimori/client";

async function requireAdminApi() {
  const user = await getCurrentUser();
  if (!user) {
    return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) } as const;
  }
  if (!user.canModerate) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

function toIso(d: Date | number) {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

function serializeAdminShort(
  row: typeof shorts.$inferSelect,
  openReports: number,
): AdminShortRow {
  return {
    id: row.id,
    publicId: row.publicId,
    platform: row.platform,
    externalId: row.externalId,
    title: row.title,
    thumbUrl: row.thumbUrl,
    durationSec: row.durationSec,
    channelTitle: row.channelTitle,
    shikimoriId: row.shikimoriId,
    animeSlug: row.animeSlug,
    animeTitle: row.animeTitle,
    matchScore: row.matchScore,
    status: row.status,
    publishedAt: toIso(row.publishedAt),
    openReports,
  };
}

export async function GET(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const includeDeleted = url.searchParams.get("deleted") === "1";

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

  let items = rows
    .filter((r) => includeDeleted || r.status !== "deleted")
    .map((r) => serializeAdminShort(r, countMap.get(r.id) || 0));

  if (q) {
    items = items.filter(
      (r) =>
        r.publicId.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.externalId.toLowerCase().includes(q) ||
        (r.animeTitle || "").toLowerCase().includes(q) ||
        (r.channelTitle || "").toLowerCase().includes(q) ||
        String(r.shikimoriId || "").includes(q),
    );
  }

  const openReports = db
    .select()
    .from(shortReports)
    .where(eq(shortReports.status, "open"))
    .orderBy(desc(shortReports.createdAt))
    .limit(100)
    .all()
    .map(
      (r): AdminShortReport => ({
        id: r.id,
        shortId: r.shortId,
        publicId: r.publicId,
        reason: r.reason,
        status: r.status,
        createdAt: toIso(r.createdAt),
        reporterUserId: r.reporterUserId,
      }),
    );

  return NextResponse.json({ items, openReports });
}

export async function PATCH(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;
  const { user } = gate;

  let body: {
    id?: string;
    action?: string;
    reason?: string;
    shikimoriId?: number | null;
    resolveReportId?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const action = typeof body.action === "string" ? body.action.trim() : "";
  if (!id || !action) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const db = getDb();
  const row = db.select().from(shorts).where(eq(shorts.id, id)).get();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const now = new Date();

  if (action === "disable") {
    const reason =
      typeof body.reason === "string" ? body.reason.trim().slice(0, 300) || null : null;
    db.update(shorts)
      .set({
        status: "disabled",
        disabledBy: user.username,
        disabledReason: reason,
        updatedAt: now,
      })
      .where(eq(shorts.id, id))
      .run();
  } else if (action === "enable") {
    db.update(shorts)
      .set({
        status: "published",
        disabledBy: null,
        disabledReason: null,
        updatedAt: now,
        publishedAt: row.status === "published" ? row.publishedAt : now,
      })
      .where(eq(shorts.id, id))
      .run();
  } else if (action === "delete") {
    db.update(shorts)
      .set({
        status: "deleted",
        disabledBy: user.username,
        disabledReason:
          typeof body.reason === "string" ? body.reason.trim().slice(0, 300) || null : null,
        updatedAt: now,
      })
      .where(eq(shorts.id, id))
      .run();
  } else if (action === "clear_bind") {
    db.update(shorts)
      .set({
        shikimoriId: null,
        animeSlug: null,
        animeTitle: null,
        matchScore: null,
        updatedAt: now,
      })
      .where(eq(shorts.id, id))
      .run();
  } else if (action === "bind") {
    const sid = body.shikimoriId;
    if (sid == null || !Number.isFinite(Number(sid))) {
      return NextResponse.json({ error: "shikimori_id_required" }, { status: 400 });
    }
    const anime = await fetchAnimeById(String(sid));
    if (!anime) {
      return NextResponse.json({ error: "anime_not_found" }, { status: 404 });
    }
    db.update(shorts)
      .set({
        shikimoriId: Number(anime.id),
        animeSlug: animeSlug(anime),
        animeTitle: animeTitle(anime),
        matchScore: 1,
        updatedAt: now,
      })
      .where(eq(shorts.id, id))
      .run();
  } else if (action === "resolve_report") {
    const reportId =
      typeof body.resolveReportId === "string" ? body.resolveReportId.trim() : "";
    if (!reportId) {
      return NextResponse.json({ error: "report_required" }, { status: 400 });
    }
    db.update(shortReports)
      .set({
        status: "resolved",
        resolvedAt: now,
        resolvedBy: user.id,
      })
      .where(and(eq(shortReports.id, reportId), eq(shortReports.shortId, id)))
      .run();
  } else {
    return NextResponse.json({ error: "unknown_action" }, { status: 400 });
  }

  const fresh = db.select().from(shorts).where(eq(shorts.id, id)).get()!;
  const openReports = Number(
    db
      .select({ n: sql<number>`count(*)` })
      .from(shortReports)
      .where(and(eq(shortReports.shortId, id), eq(shortReports.status, "open")))
      .get()?.n ?? 0,
  );

  return NextResponse.json({ ok: true, item: serializeAdminShort(fresh, openReports) });
}

export async function DELETE(req: Request) {
  const gate = await requireAdminApi();
  if ("error" in gate && gate.error) return gate.error;

  const url = new URL(req.url);
  const id = (url.searchParams.get("id") || "").trim();
  if (!id) return NextResponse.json({ error: "id_required" }, { status: 400 });

  const db = getDb();
  const row = db.select().from(shorts).where(eq(shorts.id, id)).get();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  db.delete(shorts).where(eq(shorts.id, id)).run();
  return NextResponse.json({ ok: true });
}

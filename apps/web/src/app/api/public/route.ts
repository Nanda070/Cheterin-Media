import { NextResponse } from "next/server";
import { CHANGELOG_ENTRIES } from "@/lib/changelog/entries";
import { WHATS_NEW } from "@/lib/whats-new";
import { getDb } from "@/lib/db";
import { siteMaintenance, statusIncidents, fanApiKeys } from "@/lib/db/schema";
import { desc, eq } from "drizzle-orm";
import { createHash } from "node:crypto";
import { getPublicStatus } from "@/lib/status/public";
import { readCatalogSnapshot } from "@/lib/catalog/snapshot";
import { fanApiKeyFromRequest, isFanApiKeyShape } from "@/lib/api/fan-key";

export const dynamic = "force-dynamic";

/** Public changelog JSON API. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const resource = url.pathname.split("/").pop();

  if (resource === "changelog" || url.searchParams.get("resource") === "changelog") {
    return NextResponse.json({
      whatsNew: WHATS_NEW,
      entries: CHANGELOG_ENTRIES.slice(0, 30),
    });
  }

  if (url.searchParams.get("resource") === "status") {
    const status = await getPublicStatus();
    const incidents = getDb()
      .select()
      .from(statusIncidents)
      .orderBy(desc(statusIncidents.startedAt))
      .limit(20)
      .all();
    const maint = getDb()
      .select()
      .from(siteMaintenance)
      .where(eq(siteMaintenance.id, "default"))
      .get();
    return NextResponse.json({
      ...status,
      maintenance: Boolean(maint?.enabled),
      maintenanceMessage: maint?.message || null,
      incidents: incidents.map((i) => ({
        id: i.id,
        title: i.title,
        severity: i.severity,
        status: i.status,
        startedAt: i.startedAt.toISOString(),
        resolvedAt: i.resolvedAt?.toISOString() || null,
      })),
    });
  }

  if (url.searchParams.get("resource") === "fan") {
    // Header-only: never accept ?key= (leaks into logs / Referer / history).
    const key = fanApiKeyFromRequest(req);
    if (!isFanApiKeyShape(key)) {
      return NextResponse.json({ error: "api_key_required" }, { status: 401 });
    }
    const hash = createHash("sha256").update(key).digest("hex");
    const row = getDb().select().from(fanApiKeys).where(eq(fanApiKeys.keyHash, hash)).get();
    if (!row) return NextResponse.json({ error: "invalid_key" }, { status: 403 });
    getDb()
      .update(fanApiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(fanApiKeys.id, row.id))
      .run();
    const snap = readCatalogSnapshot();
    return NextResponse.json({
      ok: true,
      catalogCount: snap?.results?.length || 0,
      sample: (snap?.results || []).slice(0, 5).map((c) => ({
        slug: c.slug,
        title: c.title || c.title_en,
      })),
    });
  }

  return NextResponse.json({
    endpoints: [
      "?resource=changelog",
      "?resource=status",
      "?resource=fan (header X-Api-Key)",
    ],
  });
}

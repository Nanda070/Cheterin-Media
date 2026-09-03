import { desc } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { adminAuditLog, catalogRefreshDiffs } from "@/lib/db/schema";
import { getProviderHeatmap } from "@/lib/watch/resolve-guard";

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const db = getDb();
  return NextResponse.json({
    heatmap: getProviderHeatmap(24),
    diffs: db
      .select()
      .from(catalogRefreshDiffs)
      .orderBy(desc(catalogRefreshDiffs.createdAt))
      .limit(8)
      .all()
      .map((d) => ({
        id: d.id,
        summary: d.summary,
        added: d.addedJson ? JSON.parse(d.addedJson) : [],
        removed: d.removedJson ? JSON.parse(d.removedJson) : [],
        createdAt: d.createdAt.toISOString(),
      })),
    audit: db
      .select()
      .from(adminAuditLog)
      .orderBy(desc(adminAuditLog.createdAt))
      .limit(40)
      .all()
      .map((a) => ({
        id: a.id,
        actorUsername: a.actorUsername,
        action: a.action,
        target: a.target,
        details: a.details,
        createdAt: a.createdAt.toISOString(),
      })),
  });
}

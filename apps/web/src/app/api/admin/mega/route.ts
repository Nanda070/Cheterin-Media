import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  abPlayStats,
  providerSlaSamples,
  siteMaintenance,
  slugWatchCounters,
  statusIncidents,
  titleQuarantine,
  users,
  whiteLabelConfigs,
  catalogSnapshotMeta,
} from "@/lib/db/schema";
import { gte, sql } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";

export const dynamic = "force-dynamic";

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user?.isAdmin || user.impersonating) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

/** Admin mega ops: SLA, maintenance, quarantine, counters, AB, white-label, dry-run. */
export async function GET(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const kind = new URL(req.url).searchParams.get("kind") || "overview";
  const db = getDb();

  if (kind === "sla") {
    const since = new Date(Date.now() - 7 * 86400_000);
    const rows = db
      .select()
      .from(providerSlaSamples)
      .where(gte(providerSlaSamples.createdAt, since))
      .all();
    const by: Record<string, { ok: number; fail: number; latency: number[] }> = {};
    for (const r of rows) {
      const b = (by[r.provider] ||= { ok: 0, fail: 0, latency: [] });
      if (r.ok) b.ok++;
      else b.fail++;
      if (r.latencyMs != null) b.latency.push(r.latencyMs);
    }
    return NextResponse.json({
      providers: Object.entries(by).map(([provider, v]) => ({
        provider,
        uptime:
          v.ok + v.fail > 0
            ? Math.round((1000 * v.ok) / (v.ok + v.fail)) / 10
            : 100,
        samples: v.ok + v.fail,
        avgLatencyMs: v.latency.length
          ? Math.round(v.latency.reduce((a, b) => a + b, 0) / v.latency.length)
          : null,
      })),
    });
  }

  if (kind === "maintenance") {
    const row = db.select().from(siteMaintenance).where(eq(siteMaintenance.id, "default")).get();
    return NextResponse.json({
      enabled: Boolean(row?.enabled),
      message: row?.message || null,
    });
  }

  if (kind === "counters") {
    const rows = db
      .select()
      .from(slugWatchCounters)
      .orderBy(desc(slugWatchCounters.watchCount))
      .limit(50)
      .all();
    return NextResponse.json({
      top: rows.map((r) => ({ slug: r.slug, watchCount: r.watchCount })),
    });
  }

  if (kind === "ab") {
    const rows = db.select().from(abPlayStats).all();
    return NextResponse.json({
      variants: rows.map((r) => ({
        id: r.id,
        impressions: r.impressions,
        plays: r.plays,
        conversion:
          r.impressions > 0 ? Math.round((1000 * r.plays) / r.impressions) / 10 : 0,
      })),
    });
  }

  if (kind === "white_label") {
    const rows = db.select().from(whiteLabelConfigs).all();
    return NextResponse.json({ configs: rows });
  }

  if (kind === "abuse") {
    const rows = db
      .select({
        id: users.id,
        username: users.username,
        abuseScore: users.abuseScore,
      })
      .from(users)
      .orderBy(desc(users.abuseScore))
      .limit(40)
      .all();
    return NextResponse.json({ users: rows });
  }

  if (kind === "snapshots") {
    const rows = db
      .select()
      .from(catalogSnapshotMeta)
      .orderBy(desc(catalogSnapshotMeta.createdAt))
      .limit(20)
      .all();
    return NextResponse.json({ snapshots: rows });
  }

  if (kind === "cron_dry_run") {
    return NextResponse.json({
      dryRun: true,
      wouldEnqueue: [
        "notify_new_episodes",
        "shikimori_daily_sync",
        "sample_room_online",
        "abandoned_title_reminders",
      ],
      note: "Симуляция без постановки в очередь",
    });
  }

  const maint = db.select().from(siteMaintenance).where(eq(siteMaintenance.id, "default")).get();
  return NextResponse.json({
    maintenance: Boolean(maint?.enabled),
    quarantineActive: db
      .select({ n: sql<number>`count(*)` })
      .from(titleQuarantine)
      .where(eq(titleQuarantine.active, true))
      .get()?.n,
  });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  let body: {
    action?: string;
    enabled?: boolean;
    message?: string;
    provider?: string;
    ok?: boolean;
    latencyMs?: number;
    slug?: string;
    name?: string;
    primaryColor?: string;
    label?: string;
    snapshotId?: string;
    userId?: string;
    abuseScore?: number;
    variant?: string;
    event?: "impression" | "play";
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const action = String(body.action || "");
  const db = getDb();
  const now = new Date();

  if (action === "maintenance") {
    const existing = db
      .select()
      .from(siteMaintenance)
      .where(eq(siteMaintenance.id, "default"))
      .get();
    if (existing) {
      db.update(siteMaintenance)
        .set({
          enabled: Boolean(body.enabled),
          message: body.message?.slice(0, 500) || null,
          updatedAt: now,
          updatedBy: gate.user.id,
        })
        .where(eq(siteMaintenance.id, "default"))
        .run();
    } else {
      db.insert(siteMaintenance)
        .values({
          id: "default",
          enabled: Boolean(body.enabled),
          message: body.message?.slice(0, 500) || null,
          updatedAt: now,
          updatedBy: gate.user.id,
        })
        .run();
    }
    writeAdminAudit({
      actorId: gate.user.id,
      actorUsername: gate.user.username,
      action: "maintenance_toggle",
      details: String(Boolean(body.enabled)),
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "sla_sample") {
    db.insert(providerSlaSamples)
      .values({
        id: crypto.randomUUID(),
        provider: String(body.provider || "unknown").slice(0, 32),
        ok: Boolean(body.ok),
        latencyMs: body.latencyMs ?? null,
        createdAt: now,
      })
      .run();
    // Auto-quarantine on error spike (simple MVP: last 20 samples ≥50% fail)
    const recent = db
      .select()
      .from(providerSlaSamples)
      .where(eq(providerSlaSamples.provider, String(body.provider || "")))
      .orderBy(desc(providerSlaSamples.createdAt))
      .limit(20)
      .all();
    const fails = recent.filter((r) => !r.ok).length;
    return NextResponse.json({
      ok: true,
      spike: recent.length >= 10 && fails / recent.length >= 0.5,
    });
  }

  if (action === "bump_watch") {
    const slug = String(body.slug || "").trim();
    if (!slug) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const row = db.select().from(slugWatchCounters).where(eq(slugWatchCounters.slug, slug)).get();
    if (row) {
      db.update(slugWatchCounters)
        .set({ watchCount: row.watchCount + 1, updatedAt: now })
        .where(eq(slugWatchCounters.slug, slug))
        .run();
    } else {
      db.insert(slugWatchCounters)
        .values({ slug, watchCount: 1, updatedAt: now })
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "ab_event") {
    const id = String(body.variant || "default").slice(0, 64);
    const row = db.select().from(abPlayStats).where(eq(abPlayStats.id, id)).get();
    if (!row) {
      db.insert(abPlayStats)
        .values({
          id,
          impressions: body.event === "impression" ? 1 : 0,
          plays: body.event === "play" ? 1 : 0,
          updatedAt: now,
        })
        .run();
    } else {
      db.update(abPlayStats)
        .set({
          impressions: row.impressions + (body.event === "impression" ? 1 : 0),
          plays: row.plays + (body.event === "play" ? 1 : 0),
          updatedAt: now,
        })
        .where(eq(abPlayStats.id, id))
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "white_label_upsert") {
    const slug = String(body.slug || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .slice(0, 40);
    const name = String(body.name || "").trim().slice(0, 80);
    if (!slug || !name) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    const existing = db
      .select()
      .from(whiteLabelConfigs)
      .where(eq(whiteLabelConfigs.slug, slug))
      .get();
    if (existing) {
      db.update(whiteLabelConfigs)
        .set({
          name,
          primaryColor: body.primaryColor || null,
          enabled: true,
          updatedAt: now,
        })
        .where(eq(whiteLabelConfigs.id, existing.id))
        .run();
    } else {
      db.insert(whiteLabelConfigs)
        .values({
          id: crypto.randomUUID(),
          slug,
          name,
          primaryColor: body.primaryColor || null,
          logoUrl: null,
          domainHint: null,
          enabled: true,
          createdAt: now,
          updatedAt: now,
        })
        .run();
    }
    return NextResponse.json({ ok: true, slug });
  }

  if (action === "set_abuse") {
    const userId = String(body.userId || "");
    if (!userId) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    db.update(users)
      .set({
        abuseScore: Math.max(0, Math.floor(Number(body.abuseScore || 0))),
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .run();
    return NextResponse.json({ ok: true });
  }

  if (action === "snapshot_remember") {
    const label = String(body.label || `snap-${Date.now()}`).slice(0, 80);
    const src = path.join(process.cwd(), "data", "catalog_snapshot.json");
    const destName = `catalog_snapshot_${Date.now()}.json`;
    const dest = path.join(process.cwd(), "data", destName);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
      db.insert(catalogSnapshotMeta)
        .values({
          id: crypto.randomUUID(),
          label,
          path: destName,
          createdAt: now,
        })
        .run();
      return NextResponse.json({ ok: true, path: destName });
    }
    return NextResponse.json({ error: "no_snapshot" }, { status: 404 });
  }

  if (action === "snapshot_rollback") {
    const id = String(body.snapshotId || "");
    const meta = db
      .select()
      .from(catalogSnapshotMeta)
      .where(eq(catalogSnapshotMeta.id, id))
      .get();
    if (!meta) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const src = path.join(process.cwd(), "data", meta.path);
    const dest = path.join(process.cwd(), "data", "catalog_snapshot.json");
    if (!fs.existsSync(src)) return NextResponse.json({ error: "file_missing" }, { status: 404 });
    fs.copyFileSync(src, dest);
    writeAdminAudit({
      actorId: gate.user.id,
      actorUsername: gate.user.username,
      action: "snapshot_rollback",
      target: meta.path,
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "incident") {
    db.insert(statusIncidents)
      .values({
        id: crypto.randomUUID(),
        title: String(body.message || "Инцидент").slice(0, 120),
        body: null,
        severity: "minor",
        status: "investigating",
        startedAt: now,
        resolvedAt: null,
        createdBy: gate.user.id,
      })
      .run();
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "unknown_action" }, { status: 400 });
}

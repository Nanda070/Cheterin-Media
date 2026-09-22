import fs from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { checkAnicliHealth } from "@/lib/anicli/client";
import { getDb } from "@/lib/db";
import { backgroundJobs } from "@/lib/db/schema";
import { probeSqlite } from "@/lib/health/probes";
import { WHATS_NEW } from "@/lib/whats-new";

export type PublicStatusLevel = "green" | "yellow" | "red";

export type PublicStatus = {
  overall: PublicStatusLevel;
  siteOk: boolean;
  webUptime: string;
  processRssMb: number;
  bridges: {
    anicli: PublicStatusLevel;
  };
  /** SQLite open probe — no path/secrets. */
  sqliteOk: boolean;
  /** On-disk size in MB (`.db` + WAL/SHM); null if unreadable. */
  sqliteSizeMb: number | null;
  jobsPending: number;
  whatsNewId: string;
  snapshotAgeSec: number | null;
  snapshotLevel: PublicStatusLevel;
  checkedAt: string;
};

function formatUptime(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h > 48) return `${Math.floor(h / 24)}д ${h % 24}ч`;
  if (h > 0) return `${h}ч ${m}м`;
  return `${m}м`;
}

function snapshotAgeSec(): number | null {
  try {
    const p = path.join(process.cwd(), "data", "catalog_snapshot.json");
    const raw = fs.readFileSync(p, "utf8");
    const snap = JSON.parse(raw) as { savedAt?: number };
    if (!snap?.savedAt) return null;
    return Math.round((Date.now() - snap.savedAt) / 1000);
  } catch {
    return null;
  }
}

function worst(...levels: PublicStatusLevel[]): PublicStatusLevel {
  if (levels.includes("red")) return "red";
  if (levels.includes("yellow")) return "yellow";
  return "green";
}

/** Public status — no secrets, safe for unauthenticated /status. */
export async function getPublicStatus(): Promise<PublicStatus> {
  const anicliOk = await checkAnicliHealth().catch(() => false);
  const sqlite = probeSqlite();

  let jobsPending = 0;
  if (sqlite.ok) {
    try {
      jobsPending = getDb()
        .select()
        .from(backgroundJobs)
        .where(eq(backgroundJobs.status, "pending"))
        .all().length;
    } catch {
      jobsPending = 0;
    }
  }

  const age = snapshotAgeSec();
  const anicli: PublicStatusLevel = anicliOk ? "green" : "red";
  const sqliteLevel: PublicStatusLevel = sqlite.ok ? "green" : "red";
  const snapshotLevel: PublicStatusLevel =
    age == null ? "yellow" : age < 3600 ? "green" : age < 6 * 3600 ? "yellow" : "red";
  const jobsLevel: PublicStatusLevel =
    jobsPending > 80 ? "red" : jobsPending > 20 ? "yellow" : "green";

  const overall = worst(anicli, sqliteLevel, snapshotLevel, jobsLevel);

  return {
    overall,
    siteOk: true,
    webUptime: formatUptime(process.uptime()),
    processRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    bridges: { anicli },
    sqliteOk: sqlite.ok,
    sqliteSizeMb: sqlite.sizeMb,
    jobsPending,
    whatsNewId: WHATS_NEW.id,
    snapshotAgeSec: age,
    snapshotLevel,
    checkedAt: new Date().toISOString(),
  };
}

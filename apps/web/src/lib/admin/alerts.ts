import fs from "node:fs";
import path from "node:path";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, getDbPath } from "@/lib/db";
import { catalogRefreshDiffs, commentReports, reports } from "@/lib/db/schema";
import { listRecentJobs } from "@/lib/jobs/queue";

export type AdminAlertStrip = {
  openReports: number;
  failedJobs: number;
  diskLabel: string;
  diskWarn: boolean;
  cronLagLabel: string;
  cronLagWarn: boolean;
};

function bytesLabel(n: number): string {
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} КБ`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} МБ`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} ГБ`;
}

function dirSize(dir: string): number {
  try {
    if (!fs.existsSync(dir)) return 0;
    const st = fs.statSync(dir);
    if (st.isFile()) return st.size;
    let total = 0;
    for (const name of fs.readdirSync(dir)) {
      total += dirSize(path.join(dir, name));
    }
    return total;
  } catch {
    return 0;
  }
}

function fileSize(p: string): number {
  try {
    return fs.existsSync(p) ? fs.statSync(p).size : 0;
  } catch {
    return 0;
  }
}

/** Lightweight strip metrics for admin shell — never throws. */
export function getAdminAlertStrip(): AdminAlertStrip {
  try {
    const db = getDb();
    const openComment = Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(commentReports)
        .where(eq(commentReports.status, "open"))
        .get()?.n ?? 0,
    );
    const openUnified = Number(
      db
        .select({ n: sql<number>`count(*)` })
        .from(reports)
        .where(eq(reports.status, "open"))
        .get()?.n ?? 0,
    );

    const failedJobs = listRecentJobs(40).filter((j) => j.status === "failed").length;

    const cwd = process.cwd();
    const dbPath = getDbPath();
    const diskBytes =
      fileSize(dbPath) +
      fileSize(`${dbPath}-wal`) +
      fileSize(`${dbPath}-shm`) +
      fileSize(path.join(cwd, "data", "catalog_snapshot.json")) +
      dirSize(path.join(cwd, ".next", "cache", "fetch-cache")) +
      dirSize(path.join(cwd, "data", "uploads"));
    const diskWarn = diskBytes > 2 * 1024 * 1024 * 1024;

    const lastDiff = db
      .select({ createdAt: catalogRefreshDiffs.createdAt })
      .from(catalogRefreshDiffs)
      .orderBy(desc(catalogRefreshDiffs.createdAt))
      .limit(1)
      .get();

    let cronLagLabel = "ок";
    let cronLagWarn = false;
    if (lastDiff?.createdAt) {
      const ageMs = Date.now() - new Date(lastDiff.createdAt).getTime();
      const hours = Math.floor(ageMs / (60 * 60 * 1000));
      if (hours >= 36) {
        cronLagLabel = `${hours}ч назад`;
        cronLagWarn = true;
      } else if (hours >= 1) {
        cronLagLabel = `${hours}ч назад`;
      } else {
        const mins = Math.max(1, Math.floor(ageMs / 60_000));
        cronLagLabel = `${mins}м назад`;
      }
    }

    return {
      openReports: openComment + openUnified,
      failedJobs,
      diskLabel: bytesLabel(diskBytes),
      diskWarn,
      cronLagLabel,
      cronLagWarn,
    };
  } catch {
    return {
      openReports: 0,
      failedJobs: 0,
      diskLabel: "—",
      diskWarn: false,
      cronLagLabel: "ок",
      cronLagWarn: false,
    };
  }
}

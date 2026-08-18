import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDbPath } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Admin-only: download safe SQLite snapshot (via backup API). */
export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const dbPath = getDbPath();
  if (!fs.existsSync(dbPath)) {
    return NextResponse.json({ error: "db_not_found" }, { status: 404 });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-db-"));
  const backupPath = path.join(tmpDir, "chetmedia-backup.db");

  try {
    const src = new Database(dbPath, { readonly: true });
    src.pragma("wal_checkpoint(FULL)");
    src.backup(backupPath);
    src.close();

    const buf = fs.readFileSync(backupPath);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    return new NextResponse(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/x-sqlite3",
        "Content-Disposition": `attachment; filename="chetmedia-${stamp}.db"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "backup_failed" }, { status: 500 });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

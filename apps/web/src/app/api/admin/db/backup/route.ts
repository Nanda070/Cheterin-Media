import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import Database from "better-sqlite3";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDbPath } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Admin-only SQLite snapshot download.
 * Uses better-sqlite3 online backup API (safe with WAL). Must await backup()
 * before close() — closing aborts in-flight backups. Does not expose a public URL.
 */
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
  let src: Database.Database | null = null;

  try {
    src = new Database(dbPath);
    try {
      src.pragma("wal_checkpoint(PASSIVE)");
    } catch {
      /* busy — backup() still copies a consistent snapshot */
    }
    // backup() returns a Promise; closing early aborts with "connection is not open"
    await src.backup(backupPath);
    src.close();
    src = null;

    const stat = fs.statSync(backupPath);
    if (stat.size < 1024) {
      throw new Error("backup_too_small");
    }
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
    const filename = `chetmedia-${stamp}.db`;
    const nodeStream = fs.createReadStream(backupPath);
    nodeStream.on("close", () => {
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new NextResponse(webStream, {
      status: 200,
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
        "Content-Length": String(stat.size),
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    if (src) {
      try {
        src.close();
      } catch {
        /* ignore */
      }
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
    return NextResponse.json({ error: "backup_failed" }, { status: 500 });
  }
}

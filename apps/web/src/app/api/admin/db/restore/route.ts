import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { closeDb, getDbPath } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Admin-only: restore SQLite from uploaded .db (requires service restart). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const confirm = req.headers.get("x-restore-confirm");
  if (confirm !== "yes-restore-db") {
    return NextResponse.json({ error: "confirmation_required" }, { status: 400 });
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "bad_form" }, { status: 400 });
  }

  const file = form.get("file");
  if (!(file instanceof File) || file.size < 1024) {
    return NextResponse.json({ error: "invalid_file" }, { status: 400 });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-restore-"));
  const uploadPath = path.join(tmpDir, "upload.db");

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(uploadPath, buf);

    const probe = new Database(uploadPath, { readonly: true });
    const tables = probe
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
      .all();
    probe.close();
    if (!tables.length) {
      return NextResponse.json({ error: "not_sqlite_or_invalid" }, { status: 400 });
    }

    const dbPath = getDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });

    closeDb();

    const bakPath = `${dbPath}.bak-${Date.now()}`;
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, bakPath);
      for (const suffix of ["-wal", "-shm"]) {
        const wal = `${dbPath}${suffix}`;
        if (fs.existsSync(wal)) {
          fs.copyFileSync(wal, `${bakPath}${suffix}`);
        }
      }
    }

    fs.copyFileSync(uploadPath, dbPath);
    for (const suffix of ["-wal", "-shm"]) {
      const extra = `${dbPath}${suffix}`;
      if (fs.existsSync(extra)) fs.unlinkSync(extra);
    }

    // After swap: record on the restored DB (pre-swap write would be discarded).
    writeAdminAudit({
      actorId: user.id,
      actorUsername: user.username,
      action: "db_restore",
      target: path.basename(bakPath),
      details: `bytes=${file.size}`,
    });

    return NextResponse.json({
      ok: true,
      message: "База восстановлена. Перезапустите chetmedia-web для применения.",
      restartRequired: true,
      backupPath: bakPath,
    });
  } catch {
    return NextResponse.json({ error: "restore_failed" }, { status: 500 });
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

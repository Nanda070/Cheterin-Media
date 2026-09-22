import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { closeDb, getDb, getDbPath } from "@/lib/db";
import { siteMaintenance } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

/** Core tables every restore candidate must expose. */
const REQUIRED_TABLES = [
  "users",
  "sessions",
  "episode_progress",
  "comments",
  "user_lists",
  "site_maintenance",
  "admin_audit_log",
] as const;

type ProbeOk = { ok: true };
type ProbeFail = { ok: false; error: string };
type ProbeResult = ProbeOk | ProbeFail;

function probeSqliteFile(dbFile: string): ProbeResult {
  let probe: Database.Database | null = null;
  try {
    probe = new Database(dbFile, { readonly: true, fileMustExist: true });
    const integrity = String(probe.pragma("integrity_check", { simple: true }));
    if (integrity !== "ok") {
      return { ok: false, error: "integrity_failed" };
    }

    const placeholders = REQUIRED_TABLES.map(() => "?").join(",");
    const rows = probe
      .prepare(
        `SELECT name FROM sqlite_master WHERE type='table' AND name IN (${placeholders})`,
      )
      .all(...REQUIRED_TABLES) as Array<{ name: string }>;
    const found = new Set(rows.map((r) => r.name));
    for (const name of REQUIRED_TABLES) {
      if (!found.has(name)) {
        return { ok: false, error: "schema_probe_failed" };
      }
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "not_sqlite_or_invalid" };
  } finally {
    try {
      probe?.close();
    } catch {
      /* ignore */
    }
  }
}

function copySidecars(fromBase: string, toBase: string) {
  for (const suffix of ["-wal", "-shm"] as const) {
    const src = `${fromBase}${suffix}`;
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, `${toBase}${suffix}`);
    }
  }
}

function removeSidecars(base: string) {
  for (const suffix of ["-wal", "-shm"] as const) {
    const p = `${base}${suffix}`;
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
}

function restoreFromBackup(dbPath: string, bakPath: string) {
  if (!fs.existsSync(bakPath)) return;
  fs.copyFileSync(bakPath, dbPath);
  removeSidecars(dbPath);
  copySidecars(bakPath, dbPath);
}

/** Admin-only: restore SQLite from uploaded .db (requires maintenance + service restart). */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const confirm = req.headers.get("x-restore-confirm");
  if (confirm !== "yes-restore-db") {
    return NextResponse.json({ error: "confirmation_required" }, { status: 400 });
  }

  const maint = getDb()
    .select()
    .from(siteMaintenance)
    .where(eq(siteMaintenance.id, "default"))
    .get();
  if (!maint?.enabled) {
    return NextResponse.json({ error: "maintenance_required" }, { status: 400 });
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
  const dbPath = getDbPath();
  const incomingPath = `${dbPath}.incoming`;
  let bakPath: string | null = null;
  let swapped = false;

  try {
    const buf = Buffer.from(await file.arrayBuffer());
    fs.writeFileSync(uploadPath, buf);

    const uploadProbe = probeSqliteFile(uploadPath);
    if (!uploadProbe.ok) {
      return NextResponse.json({ error: uploadProbe.error }, { status: 400 });
    }

    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    closeDb();

    bakPath = `${dbPath}.bak-${Date.now()}`;
    if (fs.existsSync(dbPath)) {
      fs.copyFileSync(dbPath, bakPath);
      copySidecars(dbPath, bakPath);
    }

    // Stage → verify again → atomic-ish rename onto live path.
    fs.copyFileSync(uploadPath, incomingPath);
    removeSidecars(incomingPath);

    const incomingProbe = probeSqliteFile(incomingPath);
    if (!incomingProbe.ok) {
      try {
        fs.unlinkSync(incomingPath);
      } catch {
        /* ignore */
      }
      return NextResponse.json({ error: incomingProbe.error }, { status: 400 });
    }

    const previousPath = `${dbPath}.pre-restore`;
    try {
      if (fs.existsSync(dbPath)) {
        fs.renameSync(dbPath, previousPath);
      }
      fs.renameSync(incomingPath, dbPath);
      removeSidecars(dbPath);
      swapped = true;
      try {
        if (fs.existsSync(previousPath)) fs.unlinkSync(previousPath);
        removeSidecars(previousPath);
      } catch {
        /* ignore leftover */
      }
    } catch {
      // Roll back live file if rename mid-flight failed.
      try {
        if (fs.existsSync(incomingPath)) fs.unlinkSync(incomingPath);
      } catch {
        /* ignore */
      }
      if (fs.existsSync(previousPath) && !fs.existsSync(dbPath)) {
        fs.renameSync(previousPath, dbPath);
      } else if (bakPath) {
        restoreFromBackup(dbPath, bakPath);
      }
      return NextResponse.json({ error: "restore_failed" }, { status: 500 });
    }

    // After swap: record on the restored DB (pre-swap write would be discarded).
    writeAdminAudit({
      actorId: user.id,
      actorUsername: user.username,
      action: "db_restore",
      target: bakPath ? path.basename(bakPath) : "no-prior-db",
      details: `bytes=${file.size};integrity=ok;schema=ok`,
    });

    return NextResponse.json({
      ok: true,
      message:
        "База восстановлена. Перезапустите chetmedia-web для применения.",
      restartRequired: true,
      backupPath: bakPath,
    });
  } catch {
    if (swapped && bakPath) {
      try {
        closeDb();
        restoreFromBackup(dbPath, bakPath);
      } catch {
        /* ignore */
      }
    }
    return NextResponse.json({ error: "restore_failed" }, { status: 500 });
  } finally {
    try {
      if (fs.existsSync(incomingPath)) fs.unlinkSync(incomingPath);
    } catch {
      /* ignore */
    }
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      /* ignore */
    }
  }
}

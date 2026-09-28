import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import {
  copySidecars,
  getMaxRestoreBytes,
  probeSqliteFile,
  removeSidecars,
  RestoreFileTooLargeError,
  restoreFromBackup,
  streamFileToDisk,
} from "@/lib/admin/db-restore";
import { getCurrentUser } from "@/lib/auth/session";
import { closeDb, getDb, getDbPath } from "@/lib/db";
import { siteMaintenance } from "@/lib/db/schema";
import { apiErrorResponse } from "@/lib/observability";

export const dynamic = "force-dynamic";

/**
 * Admin-only: restore SQLite from uploaded .db.
 * Requires maintenance on. `closeDb()` is only for the file swap (not vacuum).
 * After success: **restart `chetmedia-web`** — getDb() reopen alone is not the recovery path.
 */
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

  // App-level max size, checked against the declared size BEFORE reading a
  // single byte of the body (memory/disk DoS guard).
  const maxBytes = getMaxRestoreBytes();
  if (file.size > maxBytes) {
    return NextResponse.json({ error: "file_too_large" }, { status: 413 });
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "chetmedia-restore-"));
  const uploadPath = path.join(tmpDir, "upload.db");
  const dbPath = getDbPath();
  const incomingPath = `${dbPath}.incoming`;
  let bakPath: string | null = null;
  let swapped = false;

  try {
    // Stream the upload to disk in chunks (never buffers the whole file in
    // memory); the same limit is re-enforced as bytes actually arrive, as
    // defense-in-depth beyond the upfront `file.size` check above.
    await streamFileToDisk(file, uploadPath, maxBytes);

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
    } catch (cause) {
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
      return apiErrorResponse(req, {
        error: "restore_failed",
        status: 500,
        cause,
        route: "/api/admin/db/restore",
      });
    }

    // After swap: record on the restored DB (pre-swap write would be discarded).
    writeAdminAudit({
      actorId: user.id,
      actorUsername: user.username,
      action: "db_restore",
      target: bakPath ? path.basename(bakPath) : "no-prior-db",
      details: `bytes=${file.size};integrity=ok;schema=ok`,
    });

    // Note: intentionally not returning `backupPath` — it's a server-local
    // filesystem path and must not be exposed to the client.
    // Phase F: reopen via getDb() after swap is only for this audit write;
    // operators must restart the web unit so all workers load the new file.
    return NextResponse.json({
      ok: true,
      message:
        "База восстановлена. Обязательно перезапустите chetmedia-web (systemctl restart) — reopen без restart недостаточно.",
      restartRequired: true,
    });
  } catch (err) {
    if (swapped && bakPath) {
      try {
        closeDb();
        restoreFromBackup(dbPath, bakPath);
      } catch {
        /* ignore */
      }
    }
    if (!swapped && err instanceof RestoreFileTooLargeError) {
      return NextResponse.json({ error: "file_too_large" }, { status: 413 });
    }
    return apiErrorResponse(req, {
      error: "restore_failed",
      status: 500,
      cause: err,
      route: "/api/admin/db/restore",
    });
  } finally {
    // Cleanup on every exit path (success, early return, or throw): remove
    // any staged `.incoming` file and the whole temp upload directory.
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

import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { writeAdminAudit } from "@/lib/admin/audit";
import { getCurrentUser } from "@/lib/auth/session";
import { getDbPath } from "@/lib/db";
import { adminDiskPostBodySchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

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

export async function GET() {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const cwd = process.cwd();
  const dbPath = getDbPath();
  return NextResponse.json({
    sqliteBytes: fileSize(dbPath) + fileSize(`${dbPath}-wal`) + fileSize(`${dbPath}-shm`),
    snapshotBytes: fileSize(path.join(cwd, "data", "catalog_snapshot.json")),
    fetchCacheBytes: dirSize(path.join(cwd, ".next", "cache", "fetch-cache")),
    uploadsBytes: dirSize(path.join(cwd, "data", "uploads")),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const parsed = await parseJsonBody(req, adminDiskPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const dir = path.join(process.cwd(), ".next", "cache", "fetch-cache");
  try {
    if (fs.existsSync(dir)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  } catch {
    return NextResponse.json({ error: "purge_failed" }, { status: 500 });
  }
  writeAdminAudit({
    actorId: user.id,
    actorUsername: user.username,
    action: "purge_fetch_cache",
  });
  return NextResponse.json({ ok: true, message: "fetch-cache удалён" });
}

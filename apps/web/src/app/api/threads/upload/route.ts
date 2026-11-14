import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getUploadsDir } from "@/lib/db";
import {
  sanitizeErrorStatus,
  sanitizeImageUpload,
  UPLOAD_SANITIZE_LIMITS,
} from "@/lib/uploads/sanitize";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;

/** Admin-only upload for Чредс images → `/api/threads/file/:name`. */
export async function POST(req: Request) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.canModerate) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const limited = await enforceWriteLimit(req, "threads:upload", WRITE_LIMIT.threadsUpload, user.id);
  if (limited) return limited;

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file_required" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "too_large", maxMb: 8 }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sanitized = await sanitizeImageUpload(buf, file.type, UPLOAD_SANITIZE_LIMITS.thread);
  if (!sanitized.ok) {
    const { error, status } = sanitizeErrorStatus(sanitized.error);
    return NextResponse.json({ error }, { status });
  }
  const { ext } = sanitized.image;

  const dir = getUploadsDir("threads");
  const filename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const abs = path.join(dir, filename);
  fs.writeFileSync(abs, sanitized.buffer);

  const url = `/api/threads/file/${filename}`;
  return NextResponse.json({ ok: true, url });
}

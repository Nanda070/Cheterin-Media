import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { getDb, getUploadsDir } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { checkUploadGate, recordUploadAttempt } from "@/lib/uploads/quota";
import {
  sanitizeErrorStatus,
  sanitizeImageUpload,
  UPLOAD_SANITIZE_LIMITS,
} from "@/lib/uploads/sanitize";

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(req: Request) {
  const auth = await requireMutableUser();
  if (!auth.ok) return auth.response;
  const user = auth.user;

  const gate = checkUploadGate(user.id);
  if (!gate.ok) {
    return NextResponse.json(
      { error: gate.error, until: gate.until.toISOString() },
      { status: 429 },
    );
  }

  const form = await req.formData();
  const file = form.get("banner");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file_required" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "too_large", maxMb: 2 }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const sanitized = await sanitizeImageUpload(buf, file.type, UPLOAD_SANITIZE_LIMITS.banner);
  if (!sanitized.ok) {
    const { error, status } = sanitizeErrorStatus(sanitized.error);
    return NextResponse.json({ error }, { status });
  }
  const { ext } = sanitized.image;

  const dir = getUploadsDir("banners");
  const filename = `${user.id}.${ext}`;
  const abs = path.join(dir, filename);

  for (const old of fs.readdirSync(dir)) {
    if (old.startsWith(`${user.id}.`)) {
      try {
        fs.unlinkSync(path.join(dir, old));
      } catch {
        /* ignore */
      }
    }
  }

  fs.writeFileSync(abs, sanitized.buffer);

  const profileBannerUrl = `/api/profile/banner/${user.id}?v=${Date.now()}`;
  getDb()
    .update(users)
    .set({ profileBannerUrl, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  recordUploadAttempt(user.id, "banner");

  return NextResponse.json({ ok: true, profileBannerUrl });
}
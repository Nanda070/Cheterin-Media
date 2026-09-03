import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb, getUploadsDir } from "@/lib/db";
import { users } from "@/lib/db/schema";

import { checkUploadGate, recordUploadAttempt } from "@/lib/uploads/quota";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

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

  if (!ALLOWED.has(file.type)) {
    return NextResponse.json({ error: "only_images" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "too_large", maxMb: 2 }, { status: 400 });
  }

  const ext =
    file.type === "image/png"
      ? "png"
      : file.type === "image/webp"
        ? "webp"
        : file.type === "image/gif"
          ? "gif"
          : "jpg";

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

  const buf = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(abs, buf);

  const profileBannerUrl = `/api/profile/banner/${user.id}?v=${Date.now()}`;
  getDb()
    .update(users)
    .set({ profileBannerUrl, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  recordUploadAttempt(user.id, "banner");

  return NextResponse.json({ ok: true, profileBannerUrl });
}

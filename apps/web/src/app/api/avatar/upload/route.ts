import { eq } from "drizzle-orm";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { getDb, getUploadsDir } from "@/lib/db";
import { users } from "@/lib/db/schema";
import { checkUploadGate, recordUploadAttempt } from "@/lib/uploads/quota";
import { validateImageUpload } from "@/lib/uploads/sniff";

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
  const file = form.get("avatar");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file_required" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "too_large", maxMb: 2 }, { status: 400 });
  }

  const buf = Buffer.from(await file.arrayBuffer());
  const checked = validateImageUpload(buf, file.type);
  if (!checked.ok) {
    return NextResponse.json(
      { error: checked.error === "type_mismatch" ? "type_mismatch" : "only_images" },
      { status: 400 },
    );
  }
  const { ext } = checked.image;

  const dir = getUploadsDir("avatars");
  const filename = `${user.id}.${ext}`;
  const abs = path.join(dir, filename);

  // Remove previous extensions for this user.
  for (const old of fs.readdirSync(dir)) {
    if (old.startsWith(`${user.id}.`)) {
      try {
        fs.unlinkSync(path.join(dir, old));
      } catch {
        /* ignore */
      }
    }
  }

  fs.writeFileSync(abs, buf);

  const avatarUrl = `/api/avatar/${user.id}?v=${Date.now()}`;
  getDb()
    .update(users)
    .set({ avatarUrl, updatedAt: new Date() })
    .where(eq(users.id, user.id))
    .run();

  recordUploadAttempt(user.id, "avatar");

  return NextResponse.json({ ok: true, avatarUrl });
}

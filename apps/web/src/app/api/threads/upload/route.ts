import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getUploadsDir } from "@/lib/db";
import { validateImageUpload } from "@/lib/uploads/sniff";

export const dynamic = "force-dynamic";

const MAX_BYTES = 8 * 1024 * 1024;

/** Admin-only upload for Чредс images → `/api/threads/file/:name`. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.canModerate) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "file_required" }, { status: 400 });
  }
  if (file.size > MAX_BYTES) {
    return NextResponse.json({ error: "too_large", maxMb: 8 }, { status: 400 });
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

  const dir = getUploadsDir("threads");
  const filename = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
  const abs = path.join(dir, filename);
  fs.writeFileSync(abs, buf);

  const url = `/api/threads/file/${filename}`;
  return NextResponse.json({ ok: true, url });
}

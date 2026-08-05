import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";

export const dynamic = "force-dynamic";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

type Props = { params: Promise<{ filename: string }> };

/** Public serve for uploaded thread images (Discord needs a reachable URL). */
export async function GET(_req: Request, { params }: Props) {
  const { filename } = await params;
  if (!/^[a-zA-Z0-9._-]+$/.test(filename) || filename.includes("..")) {
    return new NextResponse("Not found", { status: 404 });
  }

  const abs = path.join(getUploadsDir("threads"), filename);
  if (!fs.existsSync(abs)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const buf = fs.readFileSync(abs);
  const ext = path.extname(filename).toLowerCase();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}

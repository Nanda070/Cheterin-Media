import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getUploadsDir } from "@/lib/db";

const MIME: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
};

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ userId: string }> },
) {
  const { userId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(userId)) {
    return new NextResponse("Not found", { status: 404 });
  }

  const dir = getUploadsDir("banners");
  const match = fs.readdirSync(dir).find((f) => f.startsWith(`${userId}.`));
  if (!match) return new NextResponse("Not found", { status: 404 });

  const abs = path.join(dir, match);
  const buf = fs.readFileSync(abs);
  const ext = path.extname(match).toLowerCase();

  return new NextResponse(buf, {
    headers: {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "public, max-age=3600",
    },
  });
}

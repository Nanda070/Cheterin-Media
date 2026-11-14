import { NextRequest } from "next/server";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import {
  isAnilibriaImageCached,
  loadAnilibriaImage,
  safeAnilibriaPath,
} from "@/lib/proxy/anilibria-img";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MISS_RATE_LIMIT = { max: 300, windowMs: 60_000 };

function fail(status: number) {
  return new Response(null, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

/** `/api/img/al/storage/releases/posters/…jpg` → validated AniLibria image bytes. */
export async function GET(
  req: NextRequest,
  ctx: { params: Promise<{ path: string[] }> },
) {
  const { path: segments } = await ctx.params;
  const p = safeAnilibriaPath(segments || []);
  if (!p) return fail(400);

  if (!isAnilibriaImageCached(p)) {
    const ip = clientIpFromHeaders(req);
    if (!(await allowRateLimit(`img:${ip}`, MISS_RATE_LIMIT))) return fail(429);
  }

  const img = await loadAnilibriaImage(p, {
    malId: req.nextUrl.searchParams.get("mal"),
  });
  if (!img) return fail(502);

  return new Response(new Uint8Array(img.bytes), {
    status: 200,
    headers: {
      "Content-Type": img.contentType,
      "Content-Length": String(img.bytes.length),
      // AniLibria filenames are content-hashed — safe to cache hard.
      "Cache-Control": "public, max-age=2592000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

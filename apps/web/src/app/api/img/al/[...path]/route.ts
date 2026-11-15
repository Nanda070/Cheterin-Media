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

/** Temporary redirect to the AniLibria origin; never cached so a later hit can relay. */
function direct(p: string) {
  return new Response(null, {
    status: 307,
    headers: {
      Location: `https://aniliberty.top${p}?direct=1`,
      "Cache-Control": "no-store",
    },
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
    if (!(await allowRateLimit(`img:${ip}`, MISS_RATE_LIMIT))) return direct(p);
  }

  const img = await loadAnilibriaImage(p, {
    malId: req.nextUrl.searchParams.get("mal"),
  });
  // Origin stubs our datacenter IP for most uncached posters but serves real
  // bytes to visitors — hand the browser the direct URL instead of a 502, so
  // every bare <img>/background-image gets the fallback, not just PosterImg.
  if (!img) return direct(p);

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

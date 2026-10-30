import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { dropNights } from "@/lib/db/schema";
import {
  ensureDropRoom,
  syncDropLifecycle,
} from "@/lib/drops/lifecycle";
import { allowRateLimit, clientIpFromHeaders, rateLimitKey } from "@/lib/http/rate-limit";

type Ctx = { params: Promise<{ publicId: string }> };

/** Join drop → room code + watch URL. Creates room if needed. No bridge calls. */
export async function POST(req: Request, ctx: Ctx) {
  const ip = clientIpFromHeaders(req);
  if (
    !(await allowRateLimit(rateLimitKey("drop-join", "ip", ip), {
      max: 30,
      windowMs: 10 * 60 * 1000,
    }))
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много попыток. Подождите." },
      { status: 429 },
    );
  }

  const { publicId } = await ctx.params;
  syncDropLifecycle();

  const db = getDb();
  const drop = db
    .select()
    .from(dropNights)
    .where(eq(dropNights.publicId, publicId))
    .get();

  if (!drop || drop.status === "cancelled" || drop.status === "ended") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  const roomCode = ensureDropRoom(drop);
  const now = Date.now();
  const starts = drop.startsAt.getTime();
  const live = drop.status === "live" || starts <= now;

  if (live && drop.status === "scheduled") {
    db.update(dropNights)
      .set({ status: "live", roomCode, updatedAt: new Date() })
      .where(eq(dropNights.id, drop.id))
      .run();
  }

  return NextResponse.json({
    ok: true,
    roomCode,
    live,
    startsAt: drop.startsAt.toISOString(),
    watchUrl: `/watch/${encodeURIComponent(drop.slug)}/${drop.episode}?room=${encodeURIComponent(roomCode)}&drop=${encodeURIComponent(drop.publicId)}`,
    roomUrl: `/room/${roomCode}`,
  });
}

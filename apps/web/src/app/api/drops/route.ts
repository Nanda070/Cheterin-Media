import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dropNights } from "@/lib/db/schema";
import { makeDropPublicId } from "@/lib/drops/ids";
import {
  ensureDropRoom,
  listUpcomingDrops,
  syncDropLifecycle,
} from "@/lib/drops/lifecycle";

function serialize(d: typeof dropNights.$inferSelect) {
  return {
    id: d.id,
    publicId: d.publicId,
    title: d.title,
    slug: d.slug,
    shikimoriId: d.shikimoriId,
    episode: d.episode,
    poster: d.poster,
    startsAt: d.startsAt.toISOString(),
    roomCode: d.roomCode,
    status: d.status,
  };
}

/** Public list of upcoming / live drops. */
export async function GET() {
  syncDropLifecycle();
  const rows = listUpcomingDrops(12);
  return NextResponse.json({ drops: rows.map(serialize) });
}

/** Admin: schedule a drop night. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  let body: {
    title?: string;
    slug?: string;
    shikimoriId?: number;
    episode?: number;
    poster?: string;
    startsAt?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const title = (body.title || "").trim();
  const slug = (body.slug || "").trim();
  const shikimoriId = Number(body.shikimoriId);
  const episode = Math.max(1, Number(body.episode) || 1);
  const startsAt = body.startsAt ? new Date(body.startsAt) : null;

  if (!title || !slug || !Number.isFinite(shikimoriId) || !startsAt || Number.isNaN(startsAt.getTime())) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const now = new Date();
  const id = crypto.randomUUID();
  const publicId = makeDropPublicId();

  getDb()
    .insert(dropNights)
    .values({
      id,
      publicId,
      title,
      slug,
      shikimoriId,
      episode,
      poster: body.poster?.trim() || null,
      startsAt,
      roomCode: null,
      status: startsAt.getTime() <= now.getTime() ? "live" : "scheduled",
      createdBy: user.id,
      createdAt: now,
      updatedAt: now,
    })
    .run();

  const row = getDb().select().from(dropNights).where(eq(dropNights.id, id)).get()!;
  if (row.status === "live" || startsAt.getTime() - now.getTime() < 30 * 60 * 1000) {
    ensureDropRoom(row);
  }

  const fresh = getDb().select().from(dropNights).where(eq(dropNights.id, id)).get()!;
  return NextResponse.json({ ok: true, drop: serialize(fresh) });
}

import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { dropNights } from "@/lib/db/schema";
import { dropCreateBodySchema, parseJsonBody } from "@/lib/validation";
import { VALQAUYM_COMMUNITY, valqauymEnabled } from "@/lib/valqauym/config";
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
    community: d.community ?? null,
  };
}

/** Public list of upcoming / live drops; `?community=valqauym` narrows to tagged ones. */
export async function GET(req: Request) {
  const community = new URL(req.url).searchParams.get("community");
  if (community !== null && (community !== VALQAUYM_COMMUNITY || !valqauymEnabled())) {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }
  syncDropLifecycle();
  const rows = listUpcomingDrops(12, community ?? undefined);
  return NextResponse.json({ drops: rows.map(serialize) });
}

/** Admin: schedule a drop night. */
export async function POST(req: Request) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.isAdmin) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const parsed = await parseJsonBody(req, dropCreateBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const { title, slug, shikimoriId, episode } = body;
  const startsAt = new Date(body.startsAt);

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

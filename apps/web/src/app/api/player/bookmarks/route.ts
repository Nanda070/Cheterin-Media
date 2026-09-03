import { and, desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { episodeBookmarks, rebufferStats } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const slug = new URL(req.url).searchParams.get("slug")?.trim() || "";
  const q = getDb()
    .select()
    .from(episodeBookmarks)
    .where(
      slug
        ? and(eq(episodeBookmarks.userId, user.id), eq(episodeBookmarks.slug, slug))
        : eq(episodeBookmarks.userId, user.id),
    )
    .orderBy(desc(episodeBookmarks.createdAt))
    .limit(50)
    .all();
  return NextResponse.json({
    bookmarks: q.map((b) => ({
      id: b.id,
      slug: b.slug,
      episode: b.episode,
      seconds: b.seconds,
      note: b.note,
    })),
  });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  let body: {
    slug?: string;
    episode?: number;
    seconds?: number;
    note?: string;
    shikimoriId?: number;
    action?: string;
    rebufferCount?: number;
    rebufferMs?: number;
    provider?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  if (body.action === "rebuffer") {
    const slug = String(body.slug || "").trim();
    const episode = Number(body.episode || 1);
    if (!slug) return NextResponse.json({ error: "bad_request" }, { status: 400 });
    getDb()
      .insert(rebufferStats)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        slug,
        episode,
        provider: body.provider || null,
        rebufferCount: Math.max(0, Number(body.rebufferCount || 1)),
        rebufferMs: Math.max(0, Number(body.rebufferMs || 0)),
        createdAt: new Date(),
      })
      .run();
    return NextResponse.json({ ok: true });
  }

  const slug = String(body.slug || "").trim();
  const episode = Number(body.episode || 1);
  const seconds = Math.max(0, Math.floor(Number(body.seconds || 0)));
  if (!slug) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const id = crypto.randomUUID();
  try {
    getDb()
      .insert(episodeBookmarks)
      .values({
        id,
        userId: user.id,
        slug,
        shikimoriId: body.shikimoriId || null,
        episode,
        seconds,
        note: body.note?.slice(0, 280) || null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    return NextResponse.json({ error: "duplicate" }, { status: 409 });
  }
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  const id = new URL(req.url).searchParams.get("id")?.trim();
  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  getDb()
    .delete(episodeBookmarks)
    .where(and(eq(episodeBookmarks.id, id), eq(episodeBookmarks.userId, user.id)))
    .run();
  return NextResponse.json({ ok: true });
}

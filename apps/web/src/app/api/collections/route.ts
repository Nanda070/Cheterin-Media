import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { curatedCollections } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";
import { collectionPostBodySchema, parseJsonBody } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = getDb()
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.published, true))
    .orderBy(desc(curatedCollections.updatedAt))
    .all();
  return NextResponse.json({
    collections: rows.map((r) => ({
      slug: r.slug,
      title: r.title,
      description: r.description,
      coverUrl: r.coverUrl,
      items: safeJson(r.itemsJson),
    })),
  });
}

export async function POST(req: Request) {
  // Read-only impersonation: admins must not write as the target user.
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;
  if (!user?.isAdmin) return NextResponse.json({ error: "forbidden" }, { status: 403 });
  const limited = await enforceWriteLimit(req, "collections:post", WRITE_LIMIT.collections, user?.id);
  if (limited) return limited;
  const parsed = await parseJsonBody(req, collectionPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const slug = String(body.slug || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .slice(0, 64);
  const title = String(body.title || "").trim().slice(0, 120);
  if (!slug || !title) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const now = new Date();
  const existing = getDb()
    .select()
    .from(curatedCollections)
    .where(eq(curatedCollections.slug, slug))
    .get();
  const itemsJson = JSON.stringify(Array.isArray(body.items) ? body.items : []);
  if (existing) {
    getDb()
      .update(curatedCollections)
      .set({
        title,
        description: body.description?.slice(0, 500) || null,
        itemsJson,
        published: body.published !== false,
        updatedAt: now,
      })
      .where(eq(curatedCollections.id, existing.id))
      .run();
  } else {
    getDb()
      .insert(curatedCollections)
      .values({
        id: crypto.randomUUID(),
        slug,
        title,
        description: body.description?.slice(0, 500) || null,
        coverUrl: null,
        itemsJson,
        published: body.published !== false,
        createdBy: user.id,
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }
  return NextResponse.json({ ok: true, slug });
}

function safeJson(raw: string) {
  try {
    return JSON.parse(raw) as unknown[];
  } catch {
    return [];
  }
}

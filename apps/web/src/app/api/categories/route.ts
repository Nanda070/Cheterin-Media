import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { slugifyCategoryName } from "@/lib/auth/totp";
import { getDb } from "@/lib/db";
import { userCategories, userCategoryItems } from "@/lib/db/schema";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const url = new URL(req.url);
  const categoryId = url.searchParams.get("id");
  const db = getDb();

  if (categoryId) {
    const cat = db
      .select()
      .from(userCategories)
      .where(and(eq(userCategories.id, categoryId), eq(userCategories.userId, user.id)))
      .get();
    if (!cat) return NextResponse.json({ error: "not_found" }, { status: 404 });
    const items = db
      .select()
      .from(userCategoryItems)
      .where(eq(userCategoryItems.categoryId, cat.id))
      .all()
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return NextResponse.json({ category: cat, items });
  }

  const categories = db
    .select()
    .from(userCategories)
    .where(eq(userCategories.userId, user.id))
    .all()
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());

  const withCounts = categories.map((c) => {
    const count = db
      .select()
      .from(userCategoryItems)
      .where(eq(userCategoryItems.categoryId, c.id))
      .all().length;
    return { ...c, itemCount: count };
  });

  return NextResponse.json({ categories: withCounts });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as {
    name?: string;
    isPublic?: boolean;
    // add item
    categoryId?: string;
    shikimoriId?: number;
    slug?: string;
    title?: string;
    poster?: string | null;
  };

  const db = getDb();
  const now = new Date();

  // Add anime to existing category
  if (body.categoryId && body.shikimoriId && body.slug && body.title) {
    const cat = db
      .select()
      .from(userCategories)
      .where(and(eq(userCategories.id, body.categoryId), eq(userCategories.userId, user.id)))
      .get();
    if (!cat) return NextResponse.json({ error: "not_found" }, { status: 404 });

    const existing = db
      .select()
      .from(userCategoryItems)
      .where(
        and(
          eq(userCategoryItems.categoryId, cat.id),
          eq(userCategoryItems.shikimoriId, body.shikimoriId),
        ),
      )
      .get();

    if (!existing) {
      db.insert(userCategoryItems)
        .values({
          id: crypto.randomUUID(),
          categoryId: cat.id,
          shikimoriId: body.shikimoriId,
          slug: body.slug,
          title: body.title,
          poster: body.poster || null,
          createdAt: now,
        })
        .run();
      db.update(userCategories)
        .set({ updatedAt: now })
        .where(eq(userCategories.id, cat.id))
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  // Create category
  const name = String(body.name || "").trim().slice(0, 64);
  if (!name) return NextResponse.json({ error: "name_required" }, { status: 400 });

  let slug = slugifyCategoryName(name);
  let n = 0;
  while (
    db
      .select()
      .from(userCategories)
      .where(and(eq(userCategories.userId, user.id), eq(userCategories.slug, slug)))
      .get()
  ) {
    n += 1;
    slug = `${slugifyCategoryName(name)}-${n}`;
  }

  const id = crypto.randomUUID();
  db.insert(userCategories)
    .values({
      id,
      userId: user.id,
      name,
      slug,
      isPublic: Boolean(body.isPublic),
      createdAt: now,
      updatedAt: now,
    })
    .run();

  return NextResponse.json({ ok: true, id, slug });
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as {
    id: string;
    name?: string;
    isPublic?: boolean;
  };
  if (!body.id) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const db = getDb();
  const cat = db
    .select()
    .from(userCategories)
    .where(and(eq(userCategories.id, body.id), eq(userCategories.userId, user.id)))
    .get();
  if (!cat) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const now = new Date();
  const patch: { name?: string; slug?: string; isPublic?: boolean; updatedAt: Date } = {
    updatedAt: now,
  };

  if (typeof body.isPublic === "boolean") patch.isPublic = body.isPublic;
  if (body.name !== undefined) {
    const name = String(body.name).trim().slice(0, 64);
    if (!name) return NextResponse.json({ error: "name_required" }, { status: 400 });
    patch.name = name;
    let slug = slugifyCategoryName(name);
    const clash = db
      .select()
      .from(userCategories)
      .where(and(eq(userCategories.userId, user.id), eq(userCategories.slug, slug)))
      .get();
    if (clash && clash.id !== cat.id) {
      slug = `${slug}-${crypto.randomUUID().slice(0, 4)}`;
    }
    patch.slug = slug;
  }

  db.update(userCategories).set(patch).where(eq(userCategories.id, cat.id)).run();
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const itemId = url.searchParams.get("itemId");
  const shikimoriId = Number(url.searchParams.get("shikimoriId") || 0);

  const db = getDb();

  if (itemId || (id && shikimoriId)) {
    const cat = id
      ? db
          .select()
          .from(userCategories)
          .where(and(eq(userCategories.id, id), eq(userCategories.userId, user.id)))
          .get()
      : null;

    if (itemId) {
      const item = db.select().from(userCategoryItems).where(eq(userCategoryItems.id, itemId)).get();
      if (!item) return NextResponse.json({ error: "not_found" }, { status: 404 });
      const owner = db
        .select()
        .from(userCategories)
        .where(and(eq(userCategories.id, item.categoryId), eq(userCategories.userId, user.id)))
        .get();
      if (!owner) return NextResponse.json({ error: "not_found" }, { status: 404 });
      db.delete(userCategoryItems).where(eq(userCategoryItems.id, itemId)).run();
      return NextResponse.json({ ok: true });
    }

    if (cat && shikimoriId) {
      db.delete(userCategoryItems)
        .where(
          and(
            eq(userCategoryItems.categoryId, cat.id),
            eq(userCategoryItems.shikimoriId, shikimoriId),
          ),
        )
        .run();
      return NextResponse.json({ ok: true });
    }
  }

  if (!id) return NextResponse.json({ error: "bad_request" }, { status: 400 });
  const cat = db
    .select()
    .from(userCategories)
    .where(and(eq(userCategories.id, id), eq(userCategories.userId, user.id)))
    .get();
  if (!cat) return NextResponse.json({ error: "not_found" }, { status: 404 });

  db.delete(userCategoryItems).where(eq(userCategoryItems.categoryId, cat.id)).run();
  db.delete(userCategories).where(eq(userCategories.id, cat.id)).run();
  return NextResponse.json({ ok: true });
}

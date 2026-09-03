import { desc, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, isAdminUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { editorialChallenges } from "@/lib/db/schema";

function weekKey(d = new Date()) {
  const tmp = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = tmp.getUTCDay() || 7;
  tmp.setUTCDate(tmp.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((tmp.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${tmp.getUTCFullYear()}-W${String(week).padStart(2, "0")}`;
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) return { error: NextResponse.json({ error: "auth_required" }, { status: 401 }) };
  if (!isAdminUser(user)) {
    return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  }
  return { user };
}

export async function GET() {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;
  const row = getDb()
    .select()
    .from(editorialChallenges)
    .orderBy(desc(editorialChallenges.createdAt))
    .limit(1)
    .get();
  return NextResponse.json({
    challenge: row
      ? {
          id: row.id,
          weekKey: row.weekKey,
          title: row.title,
          description: row.description,
          targetSlug: row.targetSlug,
          badgeLabel: row.badgeLabel,
        }
      : null,
  });
}

export async function POST(req: Request) {
  const gate = await requireAdmin();
  if ("error" in gate) return gate.error;

  let body: {
    title?: string;
    description?: string | null;
    targetSlug?: string | null;
    badgeLabel?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  const title = String(body.title || "").trim();
  if (!title) return NextResponse.json({ error: "title_required" }, { status: 400 });

  const now = new Date();
  const key = weekKey(now);
  const db = getDb();
  const existing = db
    .select()
    .from(editorialChallenges)
    .where(eq(editorialChallenges.weekKey, key))
    .get();

  if (existing) {
    db.update(editorialChallenges)
      .set({
        title,
        description: body.description?.trim() || null,
        targetSlug: body.targetSlug?.trim() || null,
        badgeLabel: (body.badgeLabel || "Челлендж недели").trim().slice(0, 48),
        updatedAt: now,
      })
      .where(eq(editorialChallenges.id, existing.id))
      .run();
  } else {
    db.insert(editorialChallenges)
      .values({
        id: crypto.randomUUID(),
        weekKey: key,
        title,
        description: body.description?.trim() || null,
        targetSlug: body.targetSlug?.trim() || null,
        badgeLabel: (body.badgeLabel || "Челлендж недели").trim().slice(0, 48),
        createdAt: now,
        updatedAt: now,
      })
      .run();
  }

  return NextResponse.json({ ok: true });
}

import { and, eq, or } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { friendships, users } from "@/lib/db/schema";
import { enforceWriteLimit, WRITE_LIMIT } from "@/lib/http/write-limit";
import { friendPostBodySchema, parseJsonBody } from "@/lib/validation";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const db = getDb();
  const rows = db
    .select()
    .from(friendships)
    .where(or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)))
    .all();

  const enriched = rows.map((row) => {
    const otherId = row.requesterId === user.id ? row.addresseeId : row.requesterId;
    const other = db.select().from(users).where(eq(users.id, otherId)).get();
    return {
      id: row.id,
      status: row.status,
      direction: row.requesterId === user.id ? "out" : "in",
      user: other
        ? { id: other.id, username: other.username, displayName: other.displayName }
        : null,
    };
  });

  return NextResponse.json({ items: enriched });
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const limited = await enforceWriteLimit(req, "friends:post", WRITE_LIMIT.friends, user.id);
  if (limited) return limited;

  const parsed = await parseJsonBody(req, friendPostBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  const db = getDb();

  if (body.action === "accept" && body.id) {
    const row = db.select().from(friendships).where(eq(friendships.id, body.id)).get();
    if (!row || row.addresseeId !== user.id) {
      return NextResponse.json({ error: "not_found" }, { status: 404 });
    }
    db.update(friendships)
      .set({ status: "accepted" })
      .where(eq(friendships.id, row.id))
      .run();
    return NextResponse.json({ ok: true });
  }

  const username = (body.username || "").trim().toLowerCase();
  if (!username) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  const target = db
    .select()
    .from(users)
    .where(eq(users.username, username))
    .get();

  // case-insensitive fallback
  const targetUser =
    target ||
    db
      .select()
      .from(users)
      .all()
      .find((u) => u.username.toLowerCase() === username);

  if (!targetUser || targetUser.id === user.id) {
    return NextResponse.json({ error: "user_not_found" }, { status: 404 });
  }

  const existing = db
    .select()
    .from(friendships)
    .where(
      or(
        and(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, targetUser.id)),
        and(eq(friendships.requesterId, targetUser.id), eq(friendships.addresseeId, user.id)),
      ),
    )
    .get();

  if (existing) return NextResponse.json({ ok: true, status: existing.status });

  db.insert(friendships)
    .values({
      id: crypto.randomUUID(),
      requesterId: user.id,
      addresseeId: targetUser.id,
      status: "pending",
      createdAt: new Date(),
    })
    .run();

  return NextResponse.json({ ok: true, status: "pending" });
}

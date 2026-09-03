import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, isAdminUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";

export async function POST(req: Request) {
  const me = await getCurrentUser();
  if (!me) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  let body: { confirm?: string };
  try {
    body = (await req.json()) as { confirm?: string };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }
  if (String(body.confirm || "").trim() !== me.username) {
    return NextResponse.json(
      { error: "confirm_username", message: "Введите свой юзернейм для подтверждения" },
      { status: 400 },
    );
  }

  const db = getDb();
  if (isAdminUser(me)) {
    const admins = db.select().from(users).where(eq(users.role, "admin")).all();
    if (admins.length <= 1) {
      return NextResponse.json(
        { error: "last_admin", message: "Нельзя удалить последнего администратора" },
        { status: 400 },
      );
    }
  }

  db.delete(sessions).where(eq(sessions.userId, me.id)).run();
  db.delete(users).where(eq(users.id, me.id)).run();
  return NextResponse.json({ ok: true });
}

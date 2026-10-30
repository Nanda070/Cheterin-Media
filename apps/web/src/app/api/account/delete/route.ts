import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { isAdminUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { sessions, users } from "@/lib/db/schema";
import { accountDeleteBodySchema, parseJsonBody } from "@/lib/validation";
import { removeUserUploadFiles, sweepOrphanThreadUploads } from "@/lib/uploads/cleanup";

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const me = gate.user;

  const parsed = await parseJsonBody(req, accountDeleteBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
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

  try {
    removeUserUploadFiles(me.id);
  } catch {
    return NextResponse.json(
      { error: "media_cleanup_failed", message: "Не удалось удалить файлы аккаунта" },
      { status: 503 },
    );
  }

  db.transaction((tx) => {
    tx.delete(sessions).where(eq(sessions.userId, me.id)).run();
    tx.delete(users).where(eq(users.id, me.id)).run();
  });
  try {
    sweepOrphanThreadUploads();
  } catch {
    // The scheduled cleanup job retries the orphan sweep.
  }
  return NextResponse.json({ ok: true });
}

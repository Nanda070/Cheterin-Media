import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  exportListsAsShikimoriJson,
  importShikimoriListsForUser,
} from "@/lib/shikimori/lists-sync";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const format = new URL(req.url).searchParams.get("format");
  if (format !== "shikimori") {
    return NextResponse.json({ error: "bad_format" }, { status: 400 });
  }

  const payload = exportListsAsShikimoriJson(user.id);
  return NextResponse.json(payload);
}

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const body = (await req.json()) as { action?: string; username?: string };
  if (body.action !== "import") {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const username = (body.username || "").trim();
  if (!username) return NextResponse.json({ error: "bad_request" }, { status: 400 });

  try {
    const result = await importShikimoriListsForUser(user.id, username);
    getDb()
      .update(users)
      .set({ shikimoriUsername: username, updatedAt: new Date() })
      .where(eq(users.id, user.id))
      .run();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "import_failed";
    if (message === "shikimori_user_not_found") {
      return NextResponse.json({ error: "user_not_found" }, { status: 404 });
    }
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

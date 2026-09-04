import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { searchHistory } from "@/lib/db/schema";
import { listSearchHistory, rememberSearchQuery } from "@/lib/search/server-history";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  return NextResponse.json({ items: listSearchHistory(user.id) });
}

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const body = (await req.json()) as { query?: string };
  const query = (body.query || "").trim();
  if (query.length < 2) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  rememberSearchQuery(user.id, query);
  return NextResponse.json({ ok: true, items: listSearchHistory(user.id) });
}

/** Clear server-side search history (Очистить must persist after reload). */
export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  getDb().delete(searchHistory).where(eq(searchHistory.userId, user.id)).run();
  return NextResponse.json({ ok: true, items: [] as string[] });
}

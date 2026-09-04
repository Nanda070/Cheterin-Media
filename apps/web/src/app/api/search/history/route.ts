import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import {
  clearSearchHistoryForUser,
  listSearchHistory,
  rememberSearchQuery,
  removeSearchHistoryQuery,
} from "@/lib/search/server-history";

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

/** Clear all history, or one query via ?q= / body.query. */
export async function DELETE(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const url = new URL(req.url);
  let query = (url.searchParams.get("q") || "").trim();
  if (!query) {
    try {
      const body = (await req.json()) as { query?: string; clear?: boolean };
      query = (body.query || "").trim();
    } catch {
      /* empty body = clear all */
    }
  }

  if (query) {
    removeSearchHistoryQuery(user.id, query);
  } else {
    clearSearchHistoryForUser(user.id);
  }

  return NextResponse.json({ ok: true, items: listSearchHistory(user.id) });
}

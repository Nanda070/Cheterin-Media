import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import {
  clampSearchQuery,
  isUsableSearchQuery,
  MAX_SEARCH_QUERY_LENGTH,
} from "@/lib/search/rank";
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
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const body = (await req.json()) as { query?: string };
  const raw = String(body.query ?? "").trim();
  if (raw.length > MAX_SEARCH_QUERY_LENGTH) {
    return NextResponse.json({ error: "query_too_long" }, { status: 400 });
  }
  const query = clampSearchQuery(raw);
  if (!isUsableSearchQuery(query)) {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  rememberSearchQuery(user.id, query);
  return NextResponse.json({ ok: true, items: listSearchHistory(user.id) });
}

/** Clear all history, or one query via ?q= / body.query. */
export async function DELETE(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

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

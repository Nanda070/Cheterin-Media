import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { importAnixartListsForUser } from "@/lib/lists/anixart-import";

const MAX_BYTES = 2_000_000;

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  if (
    !allowRateLimit(`lists:anixart:${user.id}`, {
      max: 5,
      windowMs: 15 * 60 * 1000,
    }) ||
    !allowRateLimit(`lists:anixart:ip:${clientIpFromHeaders(req)}`, {
      max: 12,
      windowMs: 15 * 60 * 1000,
    })
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много импортов. Подождите." },
      { status: 429 },
    );
  }

  let body: { text?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const text = String(body.text || "");
  if (!text.trim() || text.length > MAX_BYTES) {
    return NextResponse.json({ error: "bad_file" }, { status: 400 });
  }

  try {
    const result = importAnixartListsForUser(user.id, text);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "import_failed";
    if (message === "empty_or_unrecognized") {
      return NextResponse.json(
        {
          error: "empty_or_unrecognized",
          message:
            "Файл не распознан. Нужен экспорт закладок Anixart (CSV или Anixart_Bookmarks.txt).",
        },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

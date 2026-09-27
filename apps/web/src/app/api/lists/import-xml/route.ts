import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { importXmlListsForUser } from "@/lib/lists/xml-import";
import { listImportXmlBodySchema, parseJsonBody } from "@/lib/validation";

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  if (
    !(await allowRateLimit(`lists:xml:${user.id}`, {
      max: 5,
      windowMs: 15 * 60 * 1000,
    })) ||
    !(await allowRateLimit(`lists:xml:ip:${clientIpFromHeaders(req)}`, {
      max: 12,
      windowMs: 15 * 60 * 1000,
    }))
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много импортов. Подождите." },
      { status: 429 },
    );
  }

  const parsed = await parseJsonBody(req, listImportXmlBodySchema);
  if (!parsed.ok) return parsed.response;
  const xml = parsed.data.xml;

  try {
    const result = importXmlListsForUser(user.id, xml);
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "import_failed";
    if (message === "empty_or_unrecognized") {
      return NextResponse.json(
        {
          error: "empty_or_unrecognized",
          message: "XML не распознан. Нужен экспорт Shikimori или MyAnimeList (MAL).",
        },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

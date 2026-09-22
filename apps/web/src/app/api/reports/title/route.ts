import { NextResponse } from "next/server";
import { getMutableUserOrGuest } from "@/lib/auth/session";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { createReport } from "@/lib/reports/create";

export async function POST(req: Request) {
  const gate = await getMutableUserOrGuest();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  if (
    !(await allowRateLimit(`reports:title:${user?.id || "anon"}`, {
      max: 10,
      windowMs: 10 * 60 * 1000,
    })) ||
    !(await allowRateLimit(`reports:ip:${clientIpFromHeaders(req)}`, {
      max: 40,
      windowMs: 10 * 60 * 1000,
    }))
  ) {
    return NextResponse.json({ error: "rate_limited" }, { status: 429 });
  }

  let body: { slug?: string; shikimoriId?: number; episode?: number; details?: string };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const slug = typeof body.slug === "string" ? body.slug.trim().slice(0, 200) : "";
  const sid = Number(body.shikimoriId) || 0;
  const targetId = slug || (sid > 0 ? String(sid) : "");
  if (!targetId) return NextResponse.json({ error: "target_required" }, { status: 400 });

  const details = [
    slug ? `slug=${slug}` : "",
    sid ? `shikimori=${sid}` : "",
    body.episode ? `ep=${body.episode}` : "",
    typeof body.details === "string" ? body.details.trim().slice(0, 400) : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const result = createReport({
    targetType: "title",
    targetId,
    reporterId: user?.id || null,
    reason: "other",
    details: details || "Неверная серия/тайтл",
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({ ok: true, id: result.id, already: result.already || false });
}

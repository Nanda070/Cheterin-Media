import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { createReport } from "@/lib/reports/create";
import type { ReportTargetType } from "@/lib/reports/reasons";

const TARGETS = new Set<ReportTargetType>(["thread", "comment", "short"]);

export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: "auth_required" }, { status: 401 });
  }

  if (
    !allowRateLimit(`reports:${user.id}`, { max: 15, windowMs: 10 * 60 * 1000 })
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
      { status: 429 },
    );
  }
  // Extra IP cap in case of shared accounts / token theft spam.
  if (
    !allowRateLimit(`reports:ip:${clientIpFromHeaders(req)}`, {
      max: 40,
      windowMs: 10 * 60 * 1000,
    })
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
      { status: 429 },
    );
  }

  let body: {
    targetType?: string;
    targetId?: string;
    reason?: string;
    details?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const targetType = (body.targetType || "").trim() as ReportTargetType;
  const targetId = typeof body.targetId === "string" ? body.targetId : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!TARGETS.has(targetType)) {
    return NextResponse.json({ error: "bad_target" }, { status: 400 });
  }

  const result = createReport({
    targetType,
    targetId,
    reporterId: user.id,
    reason,
    details: body.details,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, message: result.message },
      { status: result.status },
    );
  }

  return NextResponse.json({
    ok: true,
    id: result.id,
    already: result.already || false,
  });
}

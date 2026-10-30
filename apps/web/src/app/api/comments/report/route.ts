import { NextResponse } from "next/server";
import { requireMutableUser } from "@/lib/auth/session";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { createReport } from "@/lib/reports/create";
import { isReportReason } from "@/lib/reports/reasons";
import { commentReportBodySchema, parseJsonBody } from "@/lib/validation";

export async function POST(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  if (
    !(await allowRateLimit(`reports:${user.id}`, {
      max: 15,
      windowMs: 10 * 60 * 1000,
    })) ||
    !(await allowRateLimit(`reports:ip:${clientIpFromHeaders(req)}`, {
      max: 40,
      windowMs: 10 * 60 * 1000,
    }))
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
      { status: 429 },
    );
  }

  const parsed = await parseJsonBody(req, commentReportBodySchema);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;

  const commentId = typeof body.commentId === "string" ? body.commentId.trim() : "";
  if (!commentId) {
    return NextResponse.json({ error: "comment_required" }, { status: 400 });
  }

  const reasonRaw =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";
  const reasonId = isReportReason(reasonRaw) ? reasonRaw : "other";
  const details =
    typeof body.details === "string"
      ? body.details.trim().slice(0, 500)
      : reasonRaw && !isReportReason(reasonRaw)
        ? reasonRaw
        : null;

  const unified = createReport({
    targetType: "comment",
    targetId: commentId,
    reporterId: user.id,
    reason: reasonId,
    details,
  });
  if (!unified.ok) {
    return NextResponse.json(
      { error: unified.error, message: unified.message },
      { status: unified.status },
    );
  }

  return NextResponse.json({
    ok: true,
    id: unified.id,
    already: unified.already || false,
  });
}

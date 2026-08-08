import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { shortReports, shorts } from "@/lib/db/schema";
import { allowRateLimit, clientIpFromHeaders } from "@/lib/http/rate-limit";
import { createReport } from "@/lib/reports/create";
import { isReportReason } from "@/lib/reports/reasons";

export async function POST(req: Request) {
  const ip = clientIpFromHeaders(req);
  if (
    !allowRateLimit(`shorts-report:ip:${ip}`, {
      max: 20,
      windowMs: 10 * 60 * 1000,
    })
  ) {
    return NextResponse.json(
      { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
      { status: 429 },
    );
  }

  let body: { publicId?: string; reason?: string; details?: string };
  try {
    body = (await req.json()) as {
      publicId?: string;
      reason?: string;
      details?: string;
    };
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const publicId = typeof body.publicId === "string" ? body.publicId.trim() : "";
  if (!publicId) {
    return NextResponse.json({ error: "public_id_required" }, { status: 400 });
  }

  const reasonRaw =
    typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
  const reasonId = isReportReason(reasonRaw) ? reasonRaw : "other";
  const details =
    typeof body.details === "string"
      ? body.details.trim().slice(0, 500)
      : reasonRaw && !isReportReason(reasonRaw)
        ? reasonRaw
        : null;

  const user = await getCurrentUser();
  if (user) {
    if (
      !allowRateLimit(`reports:${user.id}`, { max: 15, windowMs: 10 * 60 * 1000 })
    ) {
      return NextResponse.json(
        { error: "rate_limited", message: "Слишком много жалоб. Подождите." },
        { status: 429 },
      );
    }
  }

  const unified = createReport({
    targetType: "short",
    targetId: publicId,
    reporterId: user?.id ?? null,
    reason: reasonId,
    details,
  });
  if (!unified.ok) {
    return NextResponse.json(
      { error: unified.error, message: unified.message },
      { status: unified.status },
    );
  }

  const db = getDb();
  const short = db.select().from(shorts).where(eq(shorts.publicId, publicId)).get();
  if (short && short.status !== "deleted") {
    const reporterUserId = user?.id ?? null;
    if (reporterUserId) {
      const existing = db
        .select()
        .from(shortReports)
        .where(
          and(
            eq(shortReports.shortId, short.id),
            eq(shortReports.reporterUserId, reporterUserId),
            eq(shortReports.status, "open"),
          ),
        )
        .get();
      if (!existing) {
        db.insert(shortReports)
          .values({
            id: crypto.randomUUID(),
            shortId: short.id,
            publicId: short.publicId,
            reporterUserId,
            reason: details || reasonId,
            status: "open",
            createdAt: new Date(),
            resolvedAt: null,
            resolvedBy: null,
          })
          .run();
      }
    } else {
      // Anonymous: cap open spam per short (SQLite UNIQUE allows many NULLs).
      const openAnon = db
        .select()
        .from(shortReports)
        .where(
          and(
            eq(shortReports.shortId, short.id),
            eq(shortReports.status, "open"),
          ),
        )
        .all()
        .filter((r) => !r.reporterUserId);
      if (openAnon.length < 5) {
        db.insert(shortReports)
          .values({
            id: crypto.randomUUID(),
            shortId: short.id,
            publicId: short.publicId,
            reporterUserId: null,
            reason: details || reasonId,
            status: "open",
            createdAt: new Date(),
            resolvedAt: null,
            resolvedBy: null,
          })
          .run();
      }
    }
  }

  return NextResponse.json({
    ok: true,
    id: unified.id,
    already: unified.already || false,
    publicId,
  });
}

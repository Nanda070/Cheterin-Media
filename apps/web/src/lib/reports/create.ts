import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { comments, reports, shorts, threads } from "@/lib/db/schema";
import {
  isReportReason,
  type ReportTargetType,
} from "@/lib/reports/reasons";

export type CreateReportResult =
  | { ok: true; id: string; already?: boolean }
  | { ok: false; error: string; status: number; message?: string };

export function createReport(opts: {
  targetType: ReportTargetType;
  targetId: string;
  reporterId: string | null;
  reason: string;
  details?: string | null;
}): CreateReportResult {
  const targetId = opts.targetId.trim();
  if (!targetId) {
    return { ok: false, error: "target_required", status: 400 };
  }
  if (!isReportReason(opts.reason)) {
    return { ok: false, error: "bad_reason", status: 400, message: "Некорректная причина" };
  }
  const details =
    typeof opts.details === "string"
      ? opts.details.trim().slice(0, 500) || null
      : null;

  const db = getDb();

  if (opts.targetType === "comment") {
    const comment = db.select().from(comments).where(eq(comments.id, targetId)).get();
    if (!comment) return { ok: false, error: "not_found", status: 404 };
    if (opts.reporterId && comment.userId === opts.reporterId) {
      return {
        ok: false,
        error: "cannot_report_own",
        status: 400,
        message: "Нельзя пожаловаться на свой комментарий",
      };
    }
  } else if (opts.targetType === "short") {
    const short = db
      .select()
      .from(shorts)
      .where(eq(shorts.publicId, targetId))
      .get();
    if (!short || short.status === "deleted") {
      return { ok: false, error: "not_found", status: 404 };
    }
  } else if (opts.targetType === "thread") {
    const thread = db
      .select()
      .from(threads)
      .where(eq(threads.publicId, targetId))
      .get();
    if (!thread || thread.status === "deleted") {
      return { ok: false, error: "not_found", status: 404 };
    }
  }

  if (opts.reporterId) {
    const existing = db
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.targetType, opts.targetType),
          eq(reports.targetId, targetId),
          eq(reports.reporterId, opts.reporterId),
        ),
      )
      .get();
    if (existing) {
      if (existing.status === "open") {
        return { ok: true, id: existing.id, already: true };
      }
      db.update(reports)
        .set({
          status: "open",
          reason: opts.reason,
          details,
          createdAt: new Date(),
          resolvedAt: null,
          resolvedBy: null,
        })
        .where(eq(reports.id, existing.id))
        .run();
      return { ok: true, id: existing.id };
    }
  } else {
    // SQLite UNIQUE treats each NULL reporter as distinct — cap open anon rows.
    const openAnon = db
      .select()
      .from(reports)
      .where(
        and(
          eq(reports.targetType, opts.targetType),
          eq(reports.targetId, targetId),
          eq(reports.status, "open"),
        ),
      )
      .all()
      .filter((r) => !r.reporterId);
    if (openAnon.length >= 5) {
      return { ok: true, id: openAnon[0]!.id, already: true };
    }
  }

  const id = crypto.randomUUID();
  try {
    db.insert(reports)
      .values({
        id,
        targetType: opts.targetType,
        targetId,
        reporterId: opts.reporterId,
        reason: opts.reason,
        details,
        status: "open",
        createdAt: new Date(),
        resolvedAt: null,
        resolvedBy: null,
      })
      .run();
  } catch {
    return { ok: true, id, already: true };
  }

  return { ok: true, id };
}

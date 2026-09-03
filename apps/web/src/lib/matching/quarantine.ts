import { and, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { titleQuarantine } from "@/lib/db/schema";

const FAIL_THRESHOLD = 8;

export function recordResolveOutcome(opts: {
  shikimoriId?: number | null;
  slug?: string | null;
  found: boolean;
}) {
  const sid = opts.shikimoriId;
  if (!sid || !Number.isFinite(sid) || sid <= 0) return;
  const db = getDb();
  const now = new Date();
  const row = db
    .select()
    .from(titleQuarantine)
    .where(eq(titleQuarantine.shikimoriId, sid))
    .get();

  if (opts.found) {
    if (row && row.failCount > 0) {
      db.update(titleQuarantine)
        .set({
          failCount: Math.max(0, row.failCount - 2),
          active: row.failCount - 2 >= FAIL_THRESHOLD,
          updatedAt: now,
        })
        .where(eq(titleQuarantine.shikimoriId, sid))
        .run();
    }
    return;
  }

  const next = (row?.failCount || 0) + 1;
  if (row) {
    db.update(titleQuarantine)
      .set({
        slug: opts.slug || row.slug,
        failCount: next,
        active: next >= FAIL_THRESHOLD,
        reason: next >= FAIL_THRESHOLD ? "high_resolve_fail_rate" : row.reason,
        updatedAt: now,
      })
      .where(eq(titleQuarantine.shikimoriId, sid))
      .run();
  } else {
    db.insert(titleQuarantine)
      .values({
        shikimoriId: sid,
        slug: opts.slug || null,
        failCount: next,
        active: false,
        reason: null,
        updatedAt: now,
      })
      .run();
  }
}

export function isQuarantined(shikimoriId: number | null | undefined): boolean {
  if (!shikimoriId) return false;
  const row = getDb()
    .select()
    .from(titleQuarantine)
    .where(
      and(
        eq(titleQuarantine.shikimoriId, shikimoriId),
        eq(titleQuarantine.active, true),
      ),
    )
    .get();
  return Boolean(row);
}

export function setQuarantineActive(shikimoriId: number, active: boolean) {
  getDb()
    .update(titleQuarantine)
    .set({ active, updatedAt: new Date() })
    .where(eq(titleQuarantine.shikimoriId, shikimoriId))
    .run();
}

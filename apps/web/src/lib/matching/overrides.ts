import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { episodeOrdinalMaps, providerOverrides } from "@/lib/db/schema";

export function getProviderOverride(shikimoriId: number) {
  if (!Number.isFinite(shikimoriId) || shikimoriId <= 0) return null;
  return (
    getDb()
      .select()
      .from(providerOverrides)
      .where(eq(providerOverrides.shikimoriId, shikimoriId))
      .get() || null
  );
}

export function upsertProviderOverride(opts: {
  shikimoriId: number;
  anilibriaId?: string | null;
  kodikId?: string | null;
  allohaId?: string | null;
  collapsId?: string | null;
  notes?: string | null;
  updatedBy?: string | null;
}) {
  const db = getDb();
  const now = new Date();
  const existing = db
    .select()
    .from(providerOverrides)
    .where(eq(providerOverrides.shikimoriId, opts.shikimoriId))
    .get();
  const row = {
    shikimoriId: opts.shikimoriId,
    anilibriaId: opts.anilibriaId?.trim() || null,
    kodikId: opts.kodikId?.trim() || null,
    allohaId: opts.allohaId?.trim() || null,
    collapsId: opts.collapsId?.trim() || null,
    notes: opts.notes?.trim() || null,
    updatedBy: opts.updatedBy || null,
    updatedAt: now,
  };
  if (existing) {
    db.update(providerOverrides)
      .set(row)
      .where(eq(providerOverrides.shikimoriId, opts.shikimoriId))
      .run();
  } else {
    db.insert(providerOverrides).values(row).run();
  }
}

export function mapProviderOrdinal(
  shikimoriId: number,
  provider: string,
  ordinal: number,
): number {
  const row = getDb()
    .select()
    .from(episodeOrdinalMaps)
    .where(eq(episodeOrdinalMaps.shikimoriId, shikimoriId))
    .all()
    .find(
      (r) =>
        r.provider === provider && r.providerOrdinal === ordinal,
    );
  return row?.canonicalEpisode ?? ordinal;
}

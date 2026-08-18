import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { featureFlags } from "@/lib/db/schema";

export const FEATURE_FLAG_KEYS = [
  "hanime",
  "shorts",
  "threads",
  "new_player_ui",
] as const;
export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

const ENV_DISABLE: Record<FeatureFlagKey, string> = {
  hanime: "FEATURE_DISABLE_HANIME",
  shorts: "FEATURE_DISABLE_SHORTS",
  threads: "FEATURE_DISABLE_THREADS",
  new_player_ui: "FEATURE_DISABLE_NEW_PLAYER_UI",
};

function envForcedOff(key: FeatureFlagKey): boolean {
  const raw = (process.env[ENV_DISABLE[key]] || "").trim().toLowerCase();
  return raw === "1" || raw === "true" || raw === "yes";
}

function ensureDefaults() {
  const db = getDb();
  const now = new Date();
  for (const key of FEATURE_FLAG_KEYS) {
    const row = db.select().from(featureFlags).where(eq(featureFlags.key, key)).get();
    if (!row) {
      db.insert(featureFlags)
        .values({
          key,
          enabled: true,
          rolloutPercent: 100,
          updatedAt: now,
          updatedBy: null,
        })
        .run();
    }
  }
}

function rolloutPercentFor(key: FeatureFlagKey): number {
  ensureDefaults();
  const row = getDb().select().from(featureFlags).where(eq(featureFlags.key, key)).get();
  const n = row?.rolloutPercent;
  if (typeof n !== "number" || !Number.isFinite(n)) return 100;
  return Math.max(0, Math.min(100, Math.round(n)));
}

/** Deterministic 0–99 bucket for A/B rollout. */
export function featureRolloutBucket(subjectId: string, flagKey: FeatureFlagKey): number {
  const hash = createHash("sha256").update(`${subjectId}:${flagKey}`).digest();
  return hash[0]! % 100;
}

/** Effective flag: env force-disable wins over DB (global on/off). */
export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  if (envForcedOff(key)) return false;
  try {
    ensureDefaults();
    const row = getDb().select().from(featureFlags).where(eq(featureFlags.key, key)).get();
    return row?.enabled !== false;
  } catch {
    return true;
  }
}

/** Per-subject rollout: enabled globally AND subject bucket < rollout %. */
export function isFeatureEnabledForSubject(
  key: FeatureFlagKey,
  subjectId: string,
): boolean {
  if (!isFeatureEnabled(key)) return false;
  const pct = rolloutPercentFor(key);
  if (pct >= 100) return true;
  if (pct <= 0) return false;
  return featureRolloutBucket(subjectId, key) < pct;
}

export function getAllFeatureFlags(): Array<{
  key: FeatureFlagKey;
  enabled: boolean;
  rolloutPercent: number;
  envForcedOff: boolean;
  updatedAt: Date | null;
}> {
  ensureDefaults();
  return FEATURE_FLAG_KEYS.map((key) => {
    const row = getDb().select().from(featureFlags).where(eq(featureFlags.key, key)).get();
    const forced = envForcedOff(key);
    return {
      key,
      enabled: forced ? false : row?.enabled !== false,
      rolloutPercent: rolloutPercentFor(key),
      envForcedOff: forced,
      updatedAt: row?.updatedAt ?? null,
    };
  });
}

export function setFeatureFlag(
  key: FeatureFlagKey,
  enabled: boolean,
  updatedBy?: string | null,
) {
  if (!FEATURE_FLAG_KEYS.includes(key)) {
    throw new Error("unknown_flag");
  }
  ensureDefaults();
  getDb()
    .update(featureFlags)
    .set({
      enabled,
      updatedAt: new Date(),
      updatedBy: updatedBy || null,
    })
    .where(eq(featureFlags.key, key))
    .run();
}

export function setFeatureFlagRollout(
  key: FeatureFlagKey,
  rolloutPercent: number,
  updatedBy?: string | null,
) {
  if (!FEATURE_FLAG_KEYS.includes(key)) {
    throw new Error("unknown_flag");
  }
  ensureDefaults();
  const pct = Math.max(0, Math.min(100, Math.round(rolloutPercent)));
  getDb()
    .update(featureFlags)
    .set({
      rolloutPercent: pct,
      updatedAt: new Date(),
      updatedBy: updatedBy || null,
    })
    .where(eq(featureFlags.key, key))
    .run();
}

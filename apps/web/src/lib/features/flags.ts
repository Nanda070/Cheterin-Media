import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { featureFlags } from "@/lib/db/schema";

export const FEATURE_FLAG_KEYS = ["hanime", "shorts", "threads"] as const;
export type FeatureFlagKey = (typeof FEATURE_FLAG_KEYS)[number];

const ENV_DISABLE: Record<FeatureFlagKey, string> = {
  hanime: "FEATURE_DISABLE_HANIME",
  shorts: "FEATURE_DISABLE_SHORTS",
  threads: "FEATURE_DISABLE_THREADS",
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
        .values({ key, enabled: true, updatedAt: now, updatedBy: null })
        .run();
    }
  }
}

/** Effective flag: env force-disable wins over DB. */
export function isFeatureEnabled(key: FeatureFlagKey): boolean {
  if (envForcedOff(key)) return false;
  try {
    ensureDefaults();
    const row = getDb().select().from(featureFlags).where(eq(featureFlags.key, key)).get();
    return row?.enabled !== false;
  } catch {
    // Root layout calls this during /_not-found prerender; never fail the build if DB is mid-migrate or missing.
    return true;
  }
}

export function getAllFeatureFlags(): Array<{
  key: FeatureFlagKey;
  enabled: boolean;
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

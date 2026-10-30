import type { Migration } from "./types";

/** Public API: key revocation + optional expiry. */
export const migration007PublicApiKeyLifecycle: Migration = {
  id: "007_public_api_key_lifecycle",
  description: "fan_api_keys.revoked_at / expires_at",
  up(sqlite) {
    const cols = sqlite
      .prepare("PRAGMA table_info(fan_api_keys)")
      .all() as Array<{ name: string }>;
    const has = (n: string) => cols.some((c) => c.name === n);
    if (!has("revoked_at")) sqlite.exec("ALTER TABLE fan_api_keys ADD COLUMN revoked_at INTEGER");
    if (!has("expires_at")) sqlite.exec("ALTER TABLE fan_api_keys ADD COLUMN expires_at INTEGER");
    sqlite.exec(
      "CREATE INDEX IF NOT EXISTS fan_api_keys_user_id ON fan_api_keys (user_id)",
    );
  },
};

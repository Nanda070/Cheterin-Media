/**
 * Invariant checks for the public API (validation, key lifecycle, rate limit,
 * error shape, CORS). DB-dependent part is skipped when native sqlite is unavailable.
 *
 * Usage (from apps/web): npx tsx scripts/check-public-api.ts
 */
import { randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  fanKeyHashesEqual,
  fanKeyState,
  hashFanApiKey,
  isFanApiKeyShape,
} from "../src/lib/api/fan-key";
import { publicApiQuerySchema, megaGetQuerySchema } from "../src/lib/validation/public-api";

let failed = 0;
function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else console.log(`ok: ${msg}`);
}

const now = new Date();

assert(isFanApiKeyShape(`cm_${"a".repeat(48)}`), "valid key shape");
assert(!isFanApiKeyShape("cm_short"), "short key rejected");
assert(!isFanApiKeyShape(`cm_${"G".repeat(48)}`), "non-hex rejected");
const h = hashFanApiKey("cm_x");
assert(fanKeyHashesEqual(h, h) && !fanKeyHashesEqual(h, h.slice(1)), "timing-safe compare");
assert(fanKeyState({ keyHash: h, revokedAt: null, expiresAt: null }) === "ok", "state ok");
assert(fanKeyState({ keyHash: h, revokedAt: now, expiresAt: null }) === "revoked", "state revoked");
assert(
  fanKeyState({ keyHash: h, revokedAt: null, expiresAt: new Date(Date.now() - 1000) }) === "expired",
  "state expired",
);

assert(publicApiQuerySchema.safeParse({ limit: "50", cursor: "10" }).success, "limit/cursor ok");
assert(!publicApiQuerySchema.safeParse({ limit: "1000" }).success, "limit capped at 100");
assert(!publicApiQuerySchema.safeParse({ limit: "0" }).success, "limit >= 1");
assert(!publicApiQuerySchema.safeParse({ cursor: "-1" }).success, "cursor >= 0");
assert(megaGetQuerySchema.parse({}).kind === "me", "mega kind defaults to me");
assert(!megaGetQuerySchema.safeParse({ kind: "bogus" }).success, "mega unknown kind rejected");

async function dbChecks() {
  const tmp = path.join(os.tmpdir(), `chetmedia-check-public-api-${process.pid}-${Date.now()}.db`);
  process.env.DATABASE_URL = `file:${tmp}`;
  let getDb: typeof import("../src/lib/db").getDb;
  try {
    ({ getDb } = await import("../src/lib/db"));
    getDb();
  } catch (err) {
    console.log(`skip: DB integration (${String(err).slice(0, 80)})`);
    return;
  }
  const { users, fanApiKeys } = await import("../src/lib/db/schema");
  const { GET, OPTIONS } = await import("../src/app/api/public/route");
  const { resetRateLimitStoreForTests } = await import("../src/lib/http/rate-limit");
  const d = getDb();
  const uid = randomUUID();
  d.insert(users)
    .values({
      id: uid,
      email: `pa-${uid}@example.test`,
      username: `pa_${uid.slice(0, 8)}`,
      passwordHash: "x",
      createdAt: now,
      updatedAt: now,
    })
    .run();
  const mk = (extra: { revokedAt?: Date; expiresAt?: Date; rateLimitPerMin?: number } = {}) => {
    const raw = `cm_${randomBytes(24).toString("hex")}`;
    d.insert(fanApiKeys)
      .values({
        id: randomUUID(),
        userId: uid,
        keyHash: hashFanApiKey(raw),
        label: "c",
        rateLimitPerMin: 60,
        createdAt: now,
        ...extra,
      })
      .run();
    return raw;
  };
  const call = async (qs: string, key?: string) => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
    if (key) headers.set("x-api-key", key);
    const res = await GET(new Request(`http://localhost/api/public?${qs}`, { headers }));
    return { res, body: (await res.json()) as Record<string, unknown> };
  };

  const good = mk();
  let r = await call("resource=catalog&limit=2", good);
  assert(r.res.status === 200 && r.body.apiVersion === 1, "catalog 200 + apiVersion");
  assert(
    Array.isArray(r.body.items) && (r.body.items as unknown[]).length <= 2,
    "catalog respects limit",
  );
  r = await call("resource=catalog&limit=999", good);
  assert(r.res.status === 400 && r.body.error === "bad_request", "oversized limit → 400");
  r = await call("resource=catalog", mk({ revokedAt: now }));
  assert(r.res.status === 403 && r.body.error === "key_revoked", "revoked → 403");
  r = await call("resource=fan", mk({ expiresAt: new Date(Date.now() - 1000) }));
  assert(r.res.status === 403 && r.body.error === "key_expired", "expired → 403");
  r = await call("resource=fan");
  assert(r.res.status === 401 && r.body.apiVersion === 1, "missing key → 401 with error shape");
  r = await call("resource=changelog");
  assert(r.res.headers.get("access-control-allow-origin") === "*", "CORS on GET");
  assert(OPTIONS().status === 204, "OPTIONS 204");

  const limited = mk({ rateLimitPerMin: 2 });
  await call("resource=fan", limited);
  await call("resource=fan", limited);
  r = await call("resource=fan", limited);
  assert(
    r.res.status === 429 && Boolean(r.res.headers.get("retry-after")),
    "per-key limit → 429 + Retry-After",
  );

  resetRateLimitStoreForTests();
  let last = 200;
  for (let i = 0; i < 125; i++) last = (await call("resource=changelog")).res.status;
  assert(last === 429, "per-IP limit → 429");

  try {
    fs.unlinkSync(tmp);
  } catch {
    /* ignore */
  }
}

dbChecks()
  .then(() => {
    if (failed) {
      console.error(`\n${failed} failure(s)`);
      process.exit(1);
    }
    console.log("\nall public API checks passed");
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });

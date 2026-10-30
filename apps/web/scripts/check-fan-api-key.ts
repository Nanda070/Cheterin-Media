/**
 * Invariant checks for Fan API key auth (AUDIT-PLAN D11):
 *   - fanApiKeyFromRequest reads only X-Api-Key (ignores ?key=)
 *   - isFanApiKeyShape requires cm_ prefix
 *   - public route source uses helper; no searchParams.get("key")
 *
 * Pure / source checks — no SQLite (runs on Windows even when better-sqlite3
 * is blocked by Application Control). Full DB happy-path covered in CI via
 * the same script when native module loads.
 *
 * Usage (from apps/web): npx tsx scripts/check-fan-api-key.ts
 *                         npm run check:fan-api-key
 */
import { createHash, randomBytes, randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  fanApiKeyFromRequest,
  isFanApiKeyShape,
} from "../src/lib/api/fan-key";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function req(opts: { header?: string | null; url?: string }): Request {
  const headers = new Headers();
  if (opts.header !== undefined && opts.header !== null) {
    headers.set("x-api-key", opts.header);
  }
  return new Request(opts.url ?? "http://localhost/api/public?resource=fan", {
    method: "GET",
    headers,
  });
}

// ---------------------------------------------------------------------------
// Pure: fanApiKeyFromRequest / isFanApiKeyShape
// ---------------------------------------------------------------------------

assert(fanApiKeyFromRequest(req({})) === "", "no header → empty");
assert(
  fanApiKeyFromRequest(req({ header: "  cm_abc  " })) === "cm_abc",
  "header trimmed",
);
assert(
  fanApiKeyFromRequest(
    req({
      header: undefined,
      url: "http://localhost/api/public?resource=fan&key=cm_from_query",
    }),
  ) === "",
  "?key= alone → empty (ignored)",
);
assert(
  fanApiKeyFromRequest(
    req({
      header: "cm_header",
      url: "http://localhost/api/public?resource=fan&key=cm_query",
    }),
  ) === "cm_header",
  "header wins; query ignored",
);
assert(
  fanApiKeyFromRequest(req({ header: "" })) === "",
  "empty header → empty",
);

assert(isFanApiKeyShape(`cm_${"ab".repeat(24)}`), "cm_ shape ok");
assert(!isFanApiKeyShape(""), "empty not cm_");
assert(!isFanApiKeyShape("xk_deadbeef"), "wrong prefix rejected");
assert(!isFanApiKeyShape("CM_upper"), "case-sensitive cm_");

// ---------------------------------------------------------------------------
// Source: route wires helper; no query fallback
// ---------------------------------------------------------------------------

const routeSrc = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/public/route.ts"),
  "utf8",
);
assert(
  !/searchParams\.get\(\s*["']key["']\s*\)/.test(routeSrc),
  "route must not read searchParams.get('key')",
);
assert(
  /fanApiKeyFromRequest/.test(routeSrc),
  "route uses fanApiKeyFromRequest",
);
assert(
  /isFanApiKeyShape/.test(routeSrc),
  "route uses isFanApiKeyShape",
);

const helperSrc = fs.readFileSync(
  path.join(process.cwd(), "src/lib/api/fan-key.ts"),
  "utf8",
);
assert(
  !/searchParams/.test(helperSrc),
  "fan-key helper must not touch searchParams",
);
assert(
  /x-api-key/.test(helperSrc),
  "fan-key helper reads x-api-key",
);

// ---------------------------------------------------------------------------
// Optional DB integration (skipped if better-sqlite3 cannot load)
// ---------------------------------------------------------------------------

async function tryDbIntegration(): Promise<void> {
  const tmpDbPath = path.join(
    os.tmpdir(),
    `chetmedia-check-fan-api-key-${process.pid}-${Date.now()}.db`,
  );
  process.env.DATABASE_URL = `file:${tmpDbPath}`;

  let getDb: typeof import("../src/lib/db").getDb;
  try {
    ({ getDb } = await import("../src/lib/db"));
    getDb(); // forces native open
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.log(`skip: DB integration (native sqlite unavailable: ${msg.slice(0, 80)})`);
    return;
  }

  const { users, fanApiKeys } = await import("../src/lib/db/schema");
  const { GET } = await import("../src/app/api/public/route");

  const db = getDb();
  const rawKey = `cm_${randomBytes(24).toString("hex")}`;
  const keyHash = createHash("sha256").update(rawKey).digest("hex");
  const userId = randomUUID();
  const now = new Date();

  db.insert(users)
    .values({
      id: userId,
      email: `fan-key-${randomUUID()}@example.test`,
      username: `fan_${randomUUID().slice(0, 8)}`,
      passwordHash: "not-a-real-hash",
      createdAt: now,
      updatedAt: now,
    })
    .run();

  db.insert(fanApiKeys)
    .values({
      id: randomUUID(),
      userId,
      keyHash,
      label: "check",
      rateLimitPerMin: 60,
      createdAt: now,
      lastUsedAt: null,
    })
    .run();

  async function callFan(opts: { header?: string; queryKey?: string }) {
    const u = new URL("http://localhost/api/public");
    u.searchParams.set("resource", "fan");
    if (opts.queryKey !== undefined) u.searchParams.set("key", opts.queryKey);
    const headers = new Headers();
    if (opts.header !== undefined) headers.set("x-api-key", opts.header);
    const res = await GET(new Request(u.toString(), { method: "GET", headers }));
    const body = (await res.json()) as Record<string, unknown>;
    return { status: res.status, body };
  }

  {
    const r = await callFan({ header: rawKey });
    assert(r.status === 200, `DB: X-Api-Key valid → 200 (got ${r.status})`);
    assert(r.body.ok === true, "DB: X-Api-Key valid → body.ok");
  }
  {
    const r = await callFan({ queryKey: rawKey });
    assert(r.status === 401, `DB: ?key= alone → 401 (got ${r.status})`);
    assert(r.body.error === "api_key_required", "DB: ?key= → api_key_required");
  }
  {
    const r = await callFan({ header: rawKey, queryKey: "cm_garbage" });
    assert(r.status === 200, "DB: valid header + garbage ?key= → 200");
  }
  {
    const r = await callFan({ header: `cm_${"0".repeat(48)}` });
    assert(r.status === 403, "DB: unknown cm_ key → 403");
  }

  try {
    fs.unlinkSync(tmpDbPath);
  } catch {
    /* ignore */
  }
}

async function main() {
  await tryDbIntegration();

  if (failed > 0) {
    console.error(`\n${failed} failure(s)`);
    process.exit(1);
  }
  console.log("\nall fan API key checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

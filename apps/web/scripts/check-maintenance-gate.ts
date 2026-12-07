/**
 * Invariant checks for server-side maintenance gate (AUDIT-PLAN Phase D2):
 *   - only mutating methods are gated
 *   - allowlist: /status, /admin, auth, health (and their /api/* counterparts)
 *   - maintenance ON → non-exempt mutating → 503 { error: "maintenance" }
 *   - maintenance OFF → mutating allowed
 *   - GET/HEAD/OPTIONS always pass
 *   - proxy.ts wires the gate; middleware.ts must not coexist
 *
 * Usage (from apps/web): npx tsx scripts/check-maintenance-gate.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  isMaintenanceExemptPath,
  isMutatingMethod,
  MAINTENANCE_DEFAULT_MESSAGE,
  MAINTENANCE_GATE_FAIL_OPEN,
  MAINTENANCE_MUTATION_ALLOWLIST,
  requireMaintenanceAllowed,
  type MaintenanceState,
} from "../src/lib/maintenance/gate";

let failed = 0;

function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const ON: MaintenanceState = { enabled: true, message: "Техработы (test)" };
const OFF: MaintenanceState = { enabled: false, message: null };
const ON_NO_MSG: MaintenanceState = { enabled: true, message: null };

// ---------------------------------------------------------------------------
// isMutatingMethod
// ---------------------------------------------------------------------------

assert(isMutatingMethod("POST"), "POST is mutating");
assert(isMutatingMethod("put"), "put (lowercase) is mutating");
assert(isMutatingMethod("PATCH"), "PATCH is mutating");
assert(isMutatingMethod("DELETE"), "DELETE is mutating");
assert(!isMutatingMethod("GET"), "GET is not mutating");
assert(!isMutatingMethod("HEAD"), "HEAD is not mutating");
assert(!isMutatingMethod("OPTIONS"), "OPTIONS is not mutating");
assert(!isMutatingMethod(null), "null method is not mutating");
assert(!isMutatingMethod(undefined), "undefined method is not mutating");
assert(!isMutatingMethod(""), "empty method is not mutating");

// ---------------------------------------------------------------------------
// allowlist prefixes
// ---------------------------------------------------------------------------

assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/status"),
  "allowlist includes /status",
);
assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/admin"),
  "allowlist includes /admin",
);
assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/api/admin"),
  "allowlist includes /api/admin",
);
assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/api/auth"),
  "allowlist includes /api/auth",
);
assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/api/health"),
  "allowlist includes /api/health",
);
assert(
  MAINTENANCE_MUTATION_ALLOWLIST.includes("/login"),
  "allowlist includes /login",
);

assert(isMaintenanceExemptPath("/status"), "/status exempt");
assert(isMaintenanceExemptPath("/status/incidents"), "/status/* exempt");
assert(isMaintenanceExemptPath("/admin"), "/admin exempt");
assert(isMaintenanceExemptPath("/admin/mega"), "/admin/* exempt");
assert(isMaintenanceExemptPath("/api/admin/mega"), "/api/admin/* exempt");
assert(isMaintenanceExemptPath("/api/auth/otp/send"), "/api/auth/* exempt");
assert(isMaintenanceExemptPath("/login"), "/login exempt");
assert(isMaintenanceExemptPath("/register"), "/register exempt");
assert(isMaintenanceExemptPath("/forgot-password"), "/forgot-password exempt");
assert(isMaintenanceExemptPath("/reset-password"), "/reset-password exempt");
assert(isMaintenanceExemptPath("/auth/verify"), "/auth/* exempt");
assert(isMaintenanceExemptPath("/api/health"), "/api/health exempt");
assert(isMaintenanceExemptPath("/api/health/live"), "/api/health/* exempt");

assert(!isMaintenanceExemptPath("/api/lists"), "/api/lists NOT exempt");
assert(!isMaintenanceExemptPath("/api/comments"), "/api/comments NOT exempt");
assert(!isMaintenanceExemptPath("/api/progress"), "/api/progress NOT exempt");
assert(!isMaintenanceExemptPath("/api/jobs/cron"), "/api/jobs/cron NOT exempt");
assert(!isMaintenanceExemptPath("/watch/foo"), "/watch NOT exempt");
assert(
  !isMaintenanceExemptPath("/api/administrator"),
  "prefix must not false-match /api/administrator",
);
assert(
  !isMaintenanceExemptPath("/login-extra"),
  "prefix must not false-match /login-extra",
);

// ---------------------------------------------------------------------------
// requireMaintenanceAllowed — maintenance OFF
// ---------------------------------------------------------------------------

assert(
  !requireMaintenanceAllowed("POST", "/api/lists", OFF).blocked,
  "OFF: mutating non-exempt allowed",
);
assert(
  !requireMaintenanceAllowed("DELETE", "/api/comments/1", OFF).blocked,
  "OFF: DELETE non-exempt allowed",
);

// ---------------------------------------------------------------------------
// requireMaintenanceAllowed — maintenance ON, reads always pass
// ---------------------------------------------------------------------------

for (const method of ["GET", "HEAD", "OPTIONS"] as const) {
  assert(
    !requireMaintenanceAllowed(method, "/api/lists", ON).blocked,
    `ON: ${method} always allowed (even non-exempt)`,
  );
}

// ---------------------------------------------------------------------------
// requireMaintenanceAllowed — maintenance ON, allowlist passes
// ---------------------------------------------------------------------------

const exemptMutations: Array<[string, string]> = [
  ["POST", "/api/admin/mega"],
  ["POST", "/api/auth/otp/send"],
  ["POST", "/login"],
  ["POST", "/register"],
  ["PUT", "/api/admin/users/1"],
  ["DELETE", "/api/admin/quarantine/1"],
  ["POST", "/api/health"],
  ["PATCH", "/status"],
];

for (const [method, path] of exemptMutations) {
  assert(
    !requireMaintenanceAllowed(method, path, ON).blocked,
    `ON: ${method} ${path} allowlisted`,
  );
}

// ---------------------------------------------------------------------------
// requireMaintenanceAllowed — maintenance ON, non-exempt mutating blocked
// ---------------------------------------------------------------------------

const blocked = requireMaintenanceAllowed("POST", "/api/lists", ON);
assert(blocked.blocked === true, "ON: POST /api/lists blocked");
if (blocked.blocked) {
  assert(blocked.status === 503, "blocked status is 503");
  assert(blocked.body.error === "maintenance", "blocked error code is maintenance");
  assert(
    blocked.body.message === "Техработы (test)",
    "blocked message uses DB message when set",
  );
  assert(blocked.retryAfterSec === 60, "Retry-After hint is 60s");
}

assert(
  requireMaintenanceAllowed("PUT", "/api/progress", ON).blocked,
  "ON: PUT /api/progress blocked",
);
assert(
  requireMaintenanceAllowed("PATCH", "/api/ratings", ON).blocked,
  "ON: PATCH /api/ratings blocked",
);
assert(
  requireMaintenanceAllowed("DELETE", "/api/lists/1", ON).blocked,
  "ON: DELETE /api/lists/1 blocked",
);
assert(
  requireMaintenanceAllowed("POST", "/api/jobs/cron", ON).blocked,
  "ON: POST /api/jobs/cron blocked (not on allowlist)",
);

const defaultMsg = requireMaintenanceAllowed("POST", "/api/comments", ON_NO_MSG);
assert(defaultMsg.blocked === true, "ON (no message): still blocked");
if (defaultMsg.blocked) {
  assert(
    defaultMsg.body.message === MAINTENANCE_DEFAULT_MESSAGE,
    "falls back to default Russian maintenance message",
  );
}

// ---------------------------------------------------------------------------
// Static wiring: proxy.ts present, middleware.ts gone, gate imported
// ---------------------------------------------------------------------------

const webRoot = join(__dirname, "..");
const proxyPath = join(webRoot, "src", "proxy.ts");
const middlewarePath = join(webRoot, "src", "middleware.ts");
const gatePath = join(webRoot, "src", "lib", "maintenance", "gate.ts");
const clientGatePath = join(webRoot, "src", "components", "maintenance-gate.tsx");

assert(existsSync(proxyPath), "src/proxy.ts exists (Next 16 network boundary)");
assert(!existsSync(middlewarePath), "src/middleware.ts deleted (must not coexist with proxy.ts)");
assert(existsSync(gatePath), "src/lib/maintenance/gate.ts exists");

const proxySrc = readFileSync(proxyPath, "utf8");
assert(
  /export\s+(async\s+)?function\s+proxy\s*\(/.test(proxySrc),
  "proxy.ts exports function proxy",
);
assert(
  /requireMaintenanceAllowed/.test(proxySrc),
  "proxy.ts calls requireMaintenanceAllowed",
);
assert(
  !/export\s+function\s+middleware\s*\(/.test(proxySrc),
  "proxy.ts does not export middleware",
);

const clientSrc = readFileSync(clientGatePath, "utf8");
assert(
  /UI-only/.test(clientSrc),
  "client MaintenanceGate documents UI-only role",
);

const gateSrc = readFileSync(gatePath, "utf8");
assert(MAINTENANCE_GATE_FAIL_OPEN === true, "MAINTENANCE_GATE_FAIL_OPEN is true");
assert(
  /Fail-open on SQLite read errors/.test(gateSrc),
  "gate documents fail-open on SQLite read errors",
);
assert(
  /failOpen:\s*MAINTENANCE_GATE_FAIL_OPEN/.test(gateSrc),
  "read errors log failOpen flag",
);
assert(
  /enabled:\s*false/.test(gateSrc),
  "catch path returns enabled: false (fail-open)",
);

// ---------------------------------------------------------------------------

if (failed > 0) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall maintenance-gate checks passed");

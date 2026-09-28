/**
 * Invariant checks for cron Bearer auth (Phase I4):
 *   - SHA-256 → fixed buffers + timingSafeEqual
 *   - missing secret / wrong token / exact match
 *   - cron route uses isCronRequestAuthorized
 *
 * Usage (from apps/web): npx tsx scripts/check-cron-bearer.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  cronBearerAuthorized,
  isCronRequestAuthorized,
} from "../src/lib/jobs/cron-auth";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const secret = "cron-secret-example";

assert(
  cronBearerAuthorized(`Bearer ${secret}`, secret),
  "exact Bearer match accepted",
);
assert(
  !cronBearerAuthorized(`Bearer ${secret}x`, secret),
  "wrong token rejected",
);
assert(!cronBearerAuthorized(`bearer ${secret}`, secret), "wrong scheme rejected");
assert(!cronBearerAuthorized(secret, secret), "raw secret without Bearer rejected");
assert(!cronBearerAuthorized(null, secret), "null header rejected");
assert(!cronBearerAuthorized(`Bearer ${secret}`, ""), "empty secret rejected");
assert(!cronBearerAuthorized(`Bearer ${secret}`, null), "null secret rejected");
assert(!cronBearerAuthorized(`Bearer ${secret}`, undefined), "undefined secret rejected");

const prev = process.env.CRON_SECRET;
process.env.CRON_SECRET = secret;
const okReq = new Request("http://localhost/api/jobs/cron", {
  headers: { authorization: `Bearer ${secret}` },
});
assert(isCronRequestAuthorized(okReq), "isCronRequestAuthorized accepts env secret");
const badReq = new Request("http://localhost/api/jobs/cron", {
  headers: { authorization: "Bearer nope" },
});
assert(!isCronRequestAuthorized(badReq), "isCronRequestAuthorized rejects mismatch");
delete process.env.CRON_SECRET;
assert(
  !isCronRequestAuthorized(okReq),
  "isCronRequestAuthorized rejects when CRON_SECRET unset",
);
if (prev !== undefined) process.env.CRON_SECRET = prev;

const helperPath = join(__dirname, "..", "src", "lib", "jobs", "cron-auth.ts");
const routePath = join(__dirname, "..", "src", "app", "api", "jobs", "cron", "route.ts");

assert(existsSync(helperPath), "cron-auth helper exists");
assert(existsSync(routePath), "cron route exists");

const helperSrc = readFileSync(helperPath, "utf8");
assert(helperSrc.includes("timingSafeEqual"), "helper uses timingSafeEqual");
assert(helperSrc.includes('createHash("sha256")'), "helper digests to fixed length");

const routeSrc = readFileSync(routePath, "utf8");
assert(
  routeSrc.includes("isCronRequestAuthorized"),
  "cron route uses isCronRequestAuthorized",
);
assert(
  !/authorization\s*===/.test(routeSrc),
  "cron route does not use === on Authorization",
);

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall cron-bearer checks passed");

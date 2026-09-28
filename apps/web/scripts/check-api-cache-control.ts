/**
 * Invariant checks for API Cache-Control helper (Phase G):
 *   - mutable /api/* → private, no-store
 *   - avatar / banner / threads file allowlisted (no forced header)
 *   - non-API paths untouched
 *   - proxy.ts wires applyApiCacheControl
 *
 * Usage (from apps/web): npx tsx scripts/check-api-cache-control.ts
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  API_CACHE_CONTROL_NO_STORE,
  apiCacheControlForPath,
  applyApiCacheControl,
  isStaticApiCacheAllowlisted,
} from "../src/lib/http/cache-control";

let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    failed += 1;
    process.stderr.write(`FAIL: ${msg}\n`);
  } else {
    process.stdout.write(`ok: ${msg}\n`);
  }
}

assert(
  API_CACHE_CONTROL_NO_STORE === "private, no-store",
  "default no-store value is private, no-store",
);

assert(
  apiCacheControlForPath("/api/watch/resolve") === API_CACHE_CONTROL_NO_STORE,
  "resolve gets no-store",
);
assert(
  apiCacheControlForPath("/api/auth/login") === API_CACHE_CONTROL_NO_STORE,
  "auth gets no-store",
);
assert(
  apiCacheControlForPath("/api/progress") === API_CACHE_CONTROL_NO_STORE,
  "progress gets no-store",
);
assert(
  apiCacheControlForPath("/api/rooms") === API_CACHE_CONTROL_NO_STORE,
  "rooms gets no-store",
);
assert(
  apiCacheControlForPath("/api/avatar/upload") === API_CACHE_CONTROL_NO_STORE,
  "avatar upload (mutable) gets no-store",
);

const uuid = "550e8400-e29b-41d4-a716-446655440000";
assert(
  isStaticApiCacheAllowlisted(`/api/avatar/${uuid}`),
  "avatar GET uuid allowlisted",
);
assert(
  apiCacheControlForPath(`/api/avatar/${uuid}`) === null,
  "avatar GET does not force no-store",
);
assert(
  apiCacheControlForPath(`/api/profile/banner/${uuid}`) === null,
  "banner GET allowlisted",
);
assert(
  apiCacheControlForPath("/api/threads/file/abc.webp") === null,
  "threads file allowlisted",
);
assert(
  apiCacheControlForPath("/api/profile/banner") === API_CACHE_CONTROL_NO_STORE,
  "banner upload path not allowlisted",
);

assert(apiCacheControlForPath("/watch/foo/1") === null, "non-api untouched");
assert(apiCacheControlForPath("/") === null, "home untouched");
assert(
  apiCacheControlForPath(`/api/watch/resolve?title=x`) ===
    API_CACHE_CONTROL_NO_STORE,
  "query string stripped for policy",
);

{
  const h = new Headers();
  applyApiCacheControl(h, "/api/lists");
  assert(
    h.get("Cache-Control") === API_CACHE_CONTROL_NO_STORE,
    "applyApiCacheControl sets header",
  );
  const h2 = new Headers();
  applyApiCacheControl(h2, `/api/avatar/${uuid}`);
  assert(h2.get("Cache-Control") === null, "apply skips allowlisted");
}

const webRoot = join(__dirname, "..");

// Static: proxy.ts must wire the helper (Next 16 network boundary).
{
  const proxyPath = join(webRoot, "src", "proxy.ts");
  assert(existsSync(proxyPath), "proxy.ts exists");
  const src = readFileSync(proxyPath, "utf8");
  assert(
    src.includes("applyApiCacheControl"),
    "proxy.ts calls applyApiCacheControl",
  );
  assert(
    src.includes("@/lib/http/cache-control"),
    "proxy.ts imports cache-control helper",
  );
}

// Bridge constant + reportError on resolve failure (G1 smoke).
{
  const clientPath = join(webRoot, "src", "lib", "anicli", "client.ts");
  assert(existsSync(clientPath), "anicli client exists");
  const src = readFileSync(clientPath, "utf8");
  assert(
    src.includes('BRIDGE_UNAVAILABLE = "bridge_unavailable"'),
    "BRIDGE_UNAVAILABLE constant exported",
  );
  assert(src.includes("reportBridgeFailure"), "reportBridgeFailure helper");
  assert(
    src.includes("reportError") && src.includes('"/resolve"'),
    "resolve path reports bridge failures",
  );
}

{
  const resolvePath = join(
    webRoot,
    "src",
    "app",
    "api",
    "watch",
    "resolve",
    "route.ts",
  );
  assert(existsSync(resolvePath), "watch resolve route exists");
  const src = readFileSync(resolvePath, "utf8");
  assert(
    src.includes("BRIDGE_UNAVAILABLE"),
    "resolve route maps BRIDGE_UNAVAILABLE",
  );
}

if (failed > 0) {
  process.stderr.write(`\n${failed} check(s) failed\n`);
  process.exit(1);
}
process.stdout.write("\nall api cache-control checks passed\n");

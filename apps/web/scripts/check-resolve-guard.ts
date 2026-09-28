/**
 * Invariant checks for `/api/watch/resolve` rate-limit guard (Phase C):
 *   - client IP uses D12 helper (CF-Connecting-IP; XFF only when trusted)
 *   - resolve RL goes through shared allowRateLimit (Redis in prod)
 *   - route awaits checkResolveRateLimit
 *
 * Usage (from apps/web): npx tsx scripts/check-resolve-guard.ts
 *                         npm run check:resolve-guard
 */
import fs from "node:fs";
import path from "node:path";
import {
  RESOLVE_RATE_LIMIT,
  checkResolveRateLimit,
  clientIpFromRequest,
} from "../src/lib/watch/resolve-guard";
import {
  clientIpFromHeaderList,
  rateLimitTrustsForwarded,
  resetRateLimitStoreForTests,
} from "../src/lib/http/rate-limit";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function headersOf(entries: Record<string, string>): Headers {
  return new Headers(entries);
}

async function withEnv(
  patch: Record<string, string | undefined>,
  fn: () => void | Promise<void>,
): Promise<void> {
  const prev: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(patch)) {
    prev[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  try {
    await fn();
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

async function main() {
  assert(RESOLVE_RATE_LIMIT.max === 80, "RESOLVE_RATE_LIMIT.max is 80");
  assert(RESOLVE_RATE_LIMIT.windowMs === 60_000, "RESOLVE_RATE_LIMIT.windowMs is 60s");

  await withEnv(
    { NODE_ENV: "test", REDIS_URL: undefined, RATE_LIMIT_TRUST_FORWARDED: undefined },
    async () => {
      resetRateLimitStoreForTests();

      assert(!rateLimitTrustsForwarded(), "forwarded untrusted by default");

      const spoofed = new Request("https://example.com/api/watch/resolve", {
        headers: { "x-forwarded-for": "203.0.113.9" },
      });
      assert(
        clientIpFromRequest(spoofed) === "unknown",
        "resolve IP ignores XFF when trust unset",
      );

      const withCf = new Request("https://example.com/api/watch/resolve", {
        headers: {
          "cf-connecting-ip": "198.51.100.7",
          "x-forwarded-for": "203.0.113.9",
        },
      });
      assert(
        clientIpFromRequest(withCf) === "198.51.100.7",
        "resolve IP prefers CF-Connecting-IP",
      );

      // Same helper as D12
      assert(
        clientIpFromRequest(withCf) ===
          clientIpFromHeaderList(headersOf({
            "cf-connecting-ip": "198.51.100.7",
            "x-forwarded-for": "203.0.113.9",
          })),
        "resolve IP matches D12 clientIpFromHeaderList",
      );

      await withEnv({ RATE_LIMIT_TRUST_FORWARDED: "1" }, () => {
        const xf = new Request("https://example.com/api/watch/resolve", {
          headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" },
        });
        assert(
          clientIpFromRequest(xf) === "203.0.113.9",
          "resolve IP trusts XFF when RATE_LIMIT_TRUST_FORWARDED=1",
        );
      });

      // Sliding window via shared rate-limit store (memory in test)
      const ip = `203.0.113.${Date.now() % 200}`;
      for (let i = 0; i < RESOLVE_RATE_LIMIT.max; i += 1) {
        assert(
          await checkResolveRateLimit(ip),
          `resolve hit ${i + 1} should allow`,
        );
      }
      assert(
        !(await checkResolveRateLimit(ip)),
        "resolve hit past max should deny",
      );
    },
  );

  await withEnv(
    { NODE_ENV: "production", REDIS_URL: undefined },
    async () => {
      resetRateLimitStoreForTests();
      assert(
        !(await checkResolveRateLimit("198.51.100.99")),
        "prod without Redis: resolve rate limit fail-closed",
      );
    },
  );

  // Source wiring
  {
    const guardPath = path.join(process.cwd(), "src/lib/watch/resolve-guard.ts");
    const guardSrc = fs.readFileSync(guardPath, "utf8");
    assert(
      guardSrc.includes('from "@/lib/http/rate-limit"') ||
        guardSrc.includes("from '@/lib/http/rate-limit'"),
      "resolve-guard imports rate-limit",
    );
    assert(guardSrc.includes("allowRateLimit"), "resolve-guard uses allowRateLimit");
    assert(
      guardSrc.includes("clientIpFromHeaders"),
      "resolve-guard uses D12 clientIpFromHeaders",
    );
    assert(
      !/const ipHits = new Map/.test(guardSrc),
      "resolve-guard no longer keeps private in-memory ipHits",
    );
  }

  {
    const routePath = path.join(
      process.cwd(),
      "src/app/api/watch/resolve/route.ts",
    );
    const routeSrc = fs.readFileSync(routePath, "utf8");
    assert(
      routeSrc.includes("await checkResolveRateLimit"),
      "resolve route awaits async rate limit",
    );
  }

  if (failed > 0) {
    console.error(`\n${failed} resolve-guard check(s) failed`);
    process.exit(1);
  }
  console.log("\nall resolve-guard checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

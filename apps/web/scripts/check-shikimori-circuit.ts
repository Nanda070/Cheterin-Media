/**
 * Invariants for Shikimori upstream fail-fast / circuit breaker.
 * Usage (from apps/web): npx tsx scripts/check-shikimori-circuit.ts
 */
import {
  fetchPopularAnime,
  forceShikimoriUnavailableForTests,
  isShikimoriCircuitOpenForTests,
  resetShikimoriCircuitForTests,
} from "../src/lib/shikimori/client";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

async function main() {
  resetShikimoriCircuitForTests();
  assert(!isShikimoriCircuitOpenForTests(), "circuit starts closed");

  forceShikimoriUnavailableForTests(60_000);
  assert(isShikimoriCircuitOpenForTests(), "force opens circuit");

  const started = Date.now();
  const rows = await fetchPopularAnime(6);
  const elapsed = Date.now() - started;
  assert(Array.isArray(rows) && rows.length === 0, "open circuit returns []");
  assert(elapsed < 500, `open circuit is fail-fast (${elapsed}ms)`);

  resetShikimoriCircuitForTests();
  assert(!isShikimoriCircuitOpenForTests(), "reset closes circuit");

  if (failed) {
    console.error(`\n${failed} assertion(s) failed`);
    process.exit(1);
  }
  console.log("\nall ok");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

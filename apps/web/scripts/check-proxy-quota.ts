/**
 * Invariant checks for `/api/proxy/*` quotas + log helpers (AUDIT backlog / Phase C):
 *   - sliding-window byte budget (memory helpers)
 *   - concurrent in-flight slots
 *   - wouldExceed / record / inspect
 *   - stream tracker records bytes + truncates over cap
 *   - structured log line shape
 *   - HLS route wires quota helpers; no open CORS *; fail-closed segment CT
 *   - prod Redis required for quotas (fail-closed)
 *
 * Usage (from apps/web): npx tsx scripts/check-proxy-quota.ts
 *                         npm run check:proxy-quota
 */
import fs from "node:fs";
import path from "node:path";
import {
  PROXY_BYTE_QUOTA,
  PROXY_CONCURRENT,
  formatProxyLogLine,
  inspectProxyByteQuota,
  inspectProxyByteQuotaMemory,
  inspectProxyConcurrentMemory,
  isProxyQuotaRedisRequired,
  recordProxyBytes,
  recordProxyBytesMemory,
  releaseProxyConcurrentMemory,
  resetProxyQuotaStoreForTests,
  shouldSampleProxyOkLog,
  trackProxyBodyStream,
  tryAcquireProxyConcurrent,
  tryAcquireProxyConcurrentMemory,
  wouldExceedProxyByteQuotaMemory,
} from "../src/lib/proxy/quota";
import { segmentContentTypeAllowed } from "../src/lib/proxy/hls-policy";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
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

async function readAll(stream: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) chunks.push(value);
  }
  const total = chunks.reduce((n, c) => n + c.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.byteLength;
  }
  return out;
}

async function main() {
  resetProxyQuotaStoreForTests();

  // ---------------------------------------------------------------------------
  // Constants
  // ---------------------------------------------------------------------------

  assert(PROXY_BYTE_QUOTA.maxBytes > 0, "PROXY_BYTE_QUOTA.maxBytes positive");
  assert(PROXY_BYTE_QUOTA.windowMs > 0, "PROXY_BYTE_QUOTA.windowMs positive");
  assert(PROXY_CONCURRENT.max >= 1, "PROXY_CONCURRENT.max at least 1");
  assert(
    PROXY_BYTE_QUOTA.maxBytes === 256 * 1024 * 1024,
    "default byte budget is 256 MiB/min",
  );
  assert(PROXY_CONCURRENT.max === 8, "default concurrent is 8");

  // ---------------------------------------------------------------------------
  // Byte quota: inspect / record / wouldExceed (memory)
  // ---------------------------------------------------------------------------

  {
    const ip = "203.0.113.10";
    const opts = { maxBytes: 1000, windowMs: 60_000 };
    const empty = inspectProxyByteQuotaMemory(ip, opts, 1_000_000);
    assert(empty.allowed && empty.used === 0 && empty.remaining === 1000, "empty budget full");

    assert(!wouldExceedProxyByteQuotaMemory(ip, 500, opts, 1_000_000), "500 under empty budget");
    assert(wouldExceedProxyByteQuotaMemory(ip, 1001, opts, 1_000_000), "1001 exceeds empty budget");
    assert(!wouldExceedProxyByteQuotaMemory(ip, 0, opts, 1_000_000), "0 bytes never exceeds");
    assert(!wouldExceedProxyByteQuotaMemory(ip, -5, opts, 1_000_000), "negative treated as 0");

    const r1 = recordProxyBytesMemory(ip, 400, opts, 1_000_000);
    assert(r1.allowed && r1.used === 400 && r1.remaining === 600, "record 400");
    assert(wouldExceedProxyByteQuotaMemory(ip, 601, opts, 1_000_010), "601 would exceed after 400");
    assert(!wouldExceedProxyByteQuotaMemory(ip, 600, opts, 1_000_010), "600 fits exactly");

    const r2 = recordProxyBytesMemory(ip, 600, opts, 1_000_020);
    assert(r2.allowed && r2.used === 1000 && r2.remaining === 0, "record to exact cap");

    const r3 = recordProxyBytesMemory(ip, 1, opts, 1_000_030);
    assert(!r3.allowed && r3.used === 1001, "over-cap record marks not allowed");

    // Window expiry drops old hits (advance past the newest recorded timestamp)
    const afterWindow = inspectProxyByteQuotaMemory(ip, opts, 1_000_030 + opts.windowMs + 1);
    assert(
      afterWindow.used === 0 && afterWindow.remaining === 1000,
      "byte hits expire after windowMs",
    );
  }

  {
    // Unknown / empty IP normalizes to same bucket
    resetProxyQuotaStoreForTests();
    recordProxyBytesMemory("", 10, { maxBytes: 100, windowMs: 60_000 }, 1);
    recordProxyBytesMemory("  ", 10, { maxBytes: 100, windowMs: 60_000 }, 2);
    const u = inspectProxyByteQuotaMemory("unknown", { maxBytes: 100, windowMs: 60_000 }, 3);
    assert(u.used === 20, "blank IPs share unknown bucket");
  }

  // ---------------------------------------------------------------------------
  // Concurrent slots (memory)
  // ---------------------------------------------------------------------------

  {
    resetProxyQuotaStoreForTests();
    const ip = "198.51.100.7";
    const opts = { max: 2 };
    assert(tryAcquireProxyConcurrentMemory(ip, opts), "acquire 1/2");
    assert(tryAcquireProxyConcurrentMemory(ip, opts), "acquire 2/2");
    assert(!tryAcquireProxyConcurrentMemory(ip, opts), "deny 3rd concurrent");
    assert(inspectProxyConcurrentMemory(ip).active === 2, "inspect shows 2 active");
    releaseProxyConcurrentMemory(ip);
    assert(inspectProxyConcurrentMemory(ip).active === 1, "release → 1");
    assert(tryAcquireProxyConcurrentMemory(ip, opts), "re-acquire after release");
    releaseProxyConcurrentMemory(ip);
    releaseProxyConcurrentMemory(ip);
    releaseProxyConcurrentMemory(ip); // extra release is safe
    assert(inspectProxyConcurrentMemory(ip).active === 0, "floor at 0");
  }

  // ---------------------------------------------------------------------------
  // Phase C: prod without REDIS_URL → fail-closed
  // ---------------------------------------------------------------------------

  await withEnv(
    { NODE_ENV: "production", REDIS_URL: undefined },
    async () => {
      resetProxyQuotaStoreForTests();
      assert(isProxyQuotaRedisRequired(), "redis required for proxy quotas in production");
      assert(
        !(await tryAcquireProxyConcurrent("203.0.113.50", { max: 8 })),
        "prod without Redis: concurrent acquire fail-closed",
      );
      const budget = await inspectProxyByteQuota("203.0.113.50", {
        maxBytes: 1000,
        windowMs: 60_000,
      });
      assert(!budget.allowed && budget.remaining === 0, "prod without Redis: byte inspect fail-closed");
      const recorded = await recordProxyBytes("203.0.113.50", 10, {
        maxBytes: 1000,
        windowMs: 60_000,
      });
      assert(!recorded.allowed, "prod without Redis: byte record fail-closed");
    },
  );

  // Restore non-prod for remaining checks
  await withEnv({ NODE_ENV: "test", REDIS_URL: undefined }, async () => {
    resetProxyQuotaStoreForTests();
  });

  // ---------------------------------------------------------------------------
  // Log formatting + sample
  // ---------------------------------------------------------------------------

  {
    const line = formatProxyLogLine({
      event: "proxy_deny_bytes",
      ip: "1.2.3.4",
      path: "/api/proxy/hls",
      host: "cache.libria.fun",
      kind: "segment",
      bytes: 42,
      reason: "bandwidth_limited",
      status: 429,
    });
    assert(line.startsWith("[proxy] {"), "log line has [proxy] prefix");
    assert(line.includes('"event":"proxy_deny_bytes"'), "log includes event");
    assert(line.includes('"ip":"1.2.3.4"'), "log includes ip");
    assert(line.includes('"bytes":42'), "log includes bytes");
    assert(line.includes("bandwidth_limited"), "log includes reason");
  }

  {
    resetProxyQuotaStoreForTests();
    const hits: boolean[] = [];
    for (let i = 0; i < 20; i++) hits.push(shouldSampleProxyOkLog(5));
    const trues = hits.filter(Boolean).length;
    assert(trues === 4, `sample every 5 → 4 hits in 20 (got ${trues})`);
  }

  // ---------------------------------------------------------------------------
  // trackProxyBodyStream
  // ---------------------------------------------------------------------------

  {
    resetProxyQuotaStoreForTests();
    const ip = "192.0.2.55";
    const opts = { maxBytes: 10_000, windowMs: 60_000 };

    const src = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(100));
        controller.enqueue(new Uint8Array(50));
        controller.close();
      },
    });

    let completed: { bytes: number; truncated: boolean } | null = null;
    const tracked = trackProxyBodyStream(src, {
      ip,
      maxBytes: 10_000,
      byteQuota: opts,
      onComplete: (info) => {
        completed = { bytes: info.bytes, truncated: info.truncated };
      },
    });

    const buf = await readAll(tracked);
    assert(buf.byteLength === 150, "stream passthrough full body");
    assert(completed?.bytes === 150 && completed.truncated === false, "onComplete success");
    // Allow async recordProxyBytes to settle
    await new Promise((r) => setTimeout(r, 20));
    const used = inspectProxyByteQuotaMemory(ip, opts).used;
    assert(used === 150, "stream recorded 150 bytes toward quota");
  }

  {
    // Truncation over maxBytes
    resetProxyQuotaStoreForTests();
    const opts = { maxBytes: 10_000, windowMs: 60_000 };
    const big = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(80));
        controller.enqueue(new Uint8Array(80));
        controller.close();
      },
    });
    let truncInfo: { bytes: number; truncated: boolean } | null = null;
    const capped = trackProxyBodyStream(big, {
      ip: "192.0.2.56",
      maxBytes: 100,
      byteQuota: opts,
      onComplete: (info) => {
        truncInfo = { bytes: info.bytes, truncated: info.truncated };
      },
    });
    let threw = false;
    try {
      await readAll(capped);
    } catch {
      threw = true;
    }
    assert(threw, "over-cap stream errors with body_too_large");
    assert(truncInfo?.truncated === true, "onComplete truncated=true");
    assert((truncInfo?.bytes ?? 0) > 100, "truncate recorded bytes past cap");
  }

  // ---------------------------------------------------------------------------
  // C4: segment Content-Type fail-closed
  // ---------------------------------------------------------------------------

  {
    assert(!segmentContentTypeAllowed(""), "empty CT rejected");
    assert(!segmentContentTypeAllowed("   "), "whitespace CT rejected");
    assert(!segmentContentTypeAllowed("text/html"), "html CT rejected");
    assert(!segmentContentTypeAllowed("application/json"), "json CT rejected");
    assert(!segmentContentTypeAllowed("application/vnd.apple.mpegurl"), "playlist CT rejected as segment");
    assert(segmentContentTypeAllowed("video/mp2t"), "video/mp2t allowed");
    assert(segmentContentTypeAllowed("video/mp4; codecs=avc1"), "video/mp4 with params allowed");
    assert(segmentContentTypeAllowed("application/octet-stream"), "octet-stream allowed for CDN .ts");
  }

  // ---------------------------------------------------------------------------
  // Route wiring (static source scan)
  // ---------------------------------------------------------------------------

  {
    const routePath = path.join(
      process.cwd(),
      "src",
      "app",
      "api",
      "proxy",
      "hls",
      "route.ts",
    );
    const src = fs.readFileSync(routePath, "utf8");
    assert(src.includes("tryAcquireProxyConcurrent"), "route acquires concurrent");
    assert(src.includes("releaseProxyConcurrent"), "route releases concurrent");
    assert(
      src.includes("wouldExceedProxyByteQuota") || src.includes("inspectProxyByteQuota"),
      "route checks byte budget",
    );
    assert(src.includes("trackProxyBodyStream"), "route tracks segment bytes");
    assert(src.includes("logProxyEvent"), "route logs proxy events");
    assert(
      src.includes("bandwidth_limited") || src.includes("concurrent_limited"),
      "route returns quota deny reasons",
    );
    assert(
      !src.includes('Access-Control-Allow-Origin": "*"') &&
        !src.includes("Access-Control-Allow-Origin': '*'"),
      "route does not set CORS *",
    );
    assert(src.includes("segmentContentTypeAllowed"), "route gates segment Content-Type");
  }

  {
    const quotaSrc = fs.readFileSync(
      path.join(process.cwd(), "src/lib/proxy/quota.ts"),
      "utf8",
    );
    assert(
      quotaSrc.includes("Multi-worker bypass while memory") ||
        quotaSrc.includes("multi-worker"),
      "quota docs multi-worker memory bypass",
    );
    assert(quotaSrc.includes("REDIS_URL"), "quota mentions REDIS_URL");
    assert(quotaSrc.includes("fail-closed"), "quota mentions fail-closed");
  }

  if (failed > 0) {
    console.error(`\n${failed} proxy-quota check(s) failed`);
    process.exit(1);
  }
  console.log("\nall proxy-quota checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

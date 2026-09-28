/**
 * Invariant checks for HLS DNS TOCTOU hardening (AUDIT-PLAN D9):
 *   - resolve once; reject private / loopback / link-local answers
 *   - pin connect via custom lookup (no second DNS round-trip)
 *   - Host header stays on logical CDN hostname
 *   - redirects are manual; one hop re-validated; second hop denied
 *   - proxy route uses fetchHlsUpstream (not bare fetch)
 *
 * Usage (from apps/web): npx tsx scripts/check-hls-dns-toctou.ts
 *                         npm run check:hls-dns
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import {
  createPinnedLookup,
  fetchHlsUpstream,
  fetchPinnedOnce,
  hostAllowed,
  isPrivateOrLocalIp,
  parseAllowedHlsUrl,
  pickPinnedAddress,
  resolveHlsHost,
  type HlsResolvedAddress,
} from "../src/lib/proxy/hls-policy";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function publicAddr(address = "93.184.216.34", family: 4 | 6 = 4): HlsResolvedAddress {
  return { address, family };
}

// ---------------------------------------------------------------------------
// Pure: private IP / allowlist / pick pin
// ---------------------------------------------------------------------------

assert(isPrivateOrLocalIp("127.0.0.1"), "loopback private");
assert(isPrivateOrLocalIp("10.0.0.1"), "10/8 private");
assert(isPrivateOrLocalIp("192.168.1.1"), "192.168/16 private");
assert(isPrivateOrLocalIp("169.254.169.254"), "link-local / metadata private");
assert(isPrivateOrLocalIp("::1"), "ipv6 loopback private");
assert(isPrivateOrLocalIp("fc00::1"), "ULA private");
assert(!isPrivateOrLocalIp("93.184.216.34"), "public v4 ok");
assert(hostAllowed("cache.libria.fun"), "allowlisted subdomain");
assert(!hostAllowed("evilkodik.info"), "non-allowlisted rejected");
assert(
  pickPinnedAddress([publicAddr("1.1.1.1", 4), publicAddr("2606:4700::1", 6)]).address ===
    "1.1.1.1",
  "pick prefers IPv4",
);
assert(
  pickPinnedAddress([publicAddr("2606:4700::1", 6)]).family === 6,
  "pick falls back to IPv6",
);

{
  let calls = 0;
  const lookup = createPinnedLookup([publicAddr("203.0.113.10")]);
  lookup("cdn.libria.fun", {}, (err, address, family) => {
    calls += 1;
    assert(!err && address === "203.0.113.10" && family === 4, "pinned lookup returns verified IP");
  });
  lookup("cdn.libria.fun", { all: true }, (err, addresses) => {
    calls += 1;
    const list = addresses as { address: string; family: number }[];
    assert(
      !err && Array.isArray(list) && list[0]?.address === "203.0.113.10",
      "pinned lookup all:true returns address array",
    );
  });
  // Runtime still accepts (hostname, cb); net.LookupFunction is typed as 3-arg only.
  (
    lookup as unknown as (
      hostname: string,
      callback: (err: Error | null, address: string, family: number) => void,
    ) => void
  )("cdn.libria.fun", (err, address) => {
    calls += 1;
    assert(!err && address === "203.0.113.10", "pinned lookup (hostname, cb) form");
  });
  assert(calls === 3, "pinned lookup callable repeatedly");
}

// ---------------------------------------------------------------------------
// resolveHlsHost with injectable lookup
// ---------------------------------------------------------------------------

async function checkResolve() {
  const ok = await resolveHlsHost("cdn.libria.fun", async () => [publicAddr()]);
  assert(ok.ok === true && ok.ok && ok.addresses[0]?.address === "93.184.216.34", "resolve public ok");

  const priv = await resolveHlsHost("cdn.libria.fun", async () => [
    publicAddr("127.0.0.1"),
  ]);
  assert(priv.ok === false && !priv.ok && priv.reason === "private_ip", "resolve rejects loopback");

  const mixed = await resolveHlsHost("cdn.libria.fun", async () => [
    publicAddr(),
    publicAddr("10.1.2.3"),
  ]);
  assert(
    mixed.ok === false && !mixed.ok && mixed.reason === "private_ip",
    "resolve rejects if any answer is private",
  );

  const empty = await resolveHlsHost("cdn.libria.fun", async () => []);
  assert(empty.ok === false && !empty.ok && empty.reason === "dns_failed", "empty DNS → dns_failed");

  const bareIp = await resolveHlsHost("8.8.8.8");
  assert(bareIp.ok === false && !bareIp.ok && bareIp.reason === "bad_url", "bare public IP → bad_url");

  const loopIp = await resolveHlsHost("127.0.0.1");
  assert(
    loopIp.ok === false && !loopIp.ok && loopIp.reason === "private_ip",
    "bare loopback → private_ip",
  );
}

// ---------------------------------------------------------------------------
// fetchHlsUpstream: redirect policy with mocks (no network)
// ---------------------------------------------------------------------------

async function checkUpstreamRedirects() {
  const resolveCalls: string[] = [];
  const fetchCalls: string[] = [];

  const resolve = async (hostname: string) => {
    resolveCalls.push(hostname);
    return {
      ok: true as const,
      hostname,
      addresses: [publicAddr("198.51.100.1")],
    };
  };

  const fetchOnce = async (url: URL) => {
    fetchCalls.push(url.href);
    if (url.pathname === "/start.m3u8") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://cache.libria.fun/next.m3u8" },
      });
    }
    if (url.pathname === "/next.m3u8") {
      return new Response("#EXTM3U\n", {
        status: 200,
        headers: { "Content-Type": "application/vnd.apple.mpegurl" },
      });
    }
    if (url.pathname === "/bounce.m3u8") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://cache.libria.fun/again.m3u8" },
      });
    }
    if (url.pathname === "/again.m3u8") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://cache.libria.fun/third.m3u8" },
      });
    }
    if (url.pathname === "/evil.m3u8") {
      return new Response(null, {
        status: 302,
        headers: { Location: "https://evil.example/x.m3u8" },
      });
    }
    return new Response("nope", { status: 404 });
  };

  resolveCalls.length = 0;
  fetchCalls.length = 0;
  const oneHop = await fetchHlsUpstream(new URL("https://cdn.libria.fun/start.m3u8"), {
    resolve,
    fetchOnce,
    maxRedirects: 1,
  });
  assert(oneHop.ok === true, "one allowlisted redirect succeeds");
  assert(
    oneHop.ok && oneHop.finalUrl === "https://cache.libria.fun/next.m3u8",
    "finalUrl is redirect target",
  );
  assert(
    resolveCalls.join(",") === "cdn.libria.fun,cache.libria.fun",
    "DNS resolved once per hop (start + redirect host)",
  );
  assert(fetchCalls.length === 2, "exactly two pinned fetches for one hop");

  resolveCalls.length = 0;
  fetchCalls.length = 0;
  const twoHop = await fetchHlsUpstream(new URL("https://cdn.libria.fun/bounce.m3u8"), {
    resolve,
    fetchOnce,
    maxRedirects: 1,
  });
  assert(
    twoHop.ok === false && !twoHop.ok && twoHop.reason === "upstream_redirect",
    "second redirect hop denied",
  );

  const evil = await fetchHlsUpstream(new URL("https://cdn.libria.fun/evil.m3u8"), {
    resolve,
    fetchOnce,
    maxRedirects: 1,
  });
  assert(
    evil.ok === false && !evil.ok && evil.reason === "bad_url",
    "redirect off allowlist → bad_url",
  );

  const parsedBad = parseAllowedHlsUrl("http://127.0.0.1/x.m3u8");
  assert(parsedBad.ok === false, "direct private URL rejected by parseAllowedHlsUrl");
}

// ---------------------------------------------------------------------------
// Real local HTTP: pin to 127.0.0.1 while Host stays CDN hostname
// ---------------------------------------------------------------------------

async function checkPinnedHttp() {
  const seen: { host: string | undefined; url: string | undefined }[] = [];
  const server = http.createServer((req, res) => {
    seen.push({ host: req.headers.host, url: req.url });
    if (req.url === "/seg.ts") {
      res.writeHead(200, { "Content-Type": "video/mp2t" });
      res.end("tsdata");
      return;
    }
    if (req.url === "/big.ts") {
      // Large enough that Agent.close()-before-read would deadlock / hang.
      res.writeHead(200, {
        "Content-Type": "video/mp2t",
        "Content-Length": String(256 * 1024),
      });
      res.write(Buffer.alloc(256 * 1024, 0x47));
      res.end();
      return;
    }
    if (req.url === "/redir") {
      res.writeHead(302, { Location: "/seg.ts" });
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;

  try {
    const logical = new URL(`http://cdn.libria.fun:${port}/seg.ts`);
    const res = await fetchPinnedOnce(logical, {
      headers: { "User-Agent": "chetmedia-check" },
      addresses: [{ address: "127.0.0.1", family: 4 }],
    });
    const body = await res.text();
    assert(res.status === 200 && body === "tsdata", "pinned fetch reaches local IP");
    assert(
      seen[0]?.host === `cdn.libria.fun:${port}`,
      `Host header is logical hostname (got ${seen[0]?.host})`,
    );

    // Manual redirect: fetchPinnedOnce must NOT auto-follow
    seen.length = 0;
    const redir = await fetchPinnedOnce(new URL(`http://cdn.libria.fun:${port}/redir`), {
      headers: {},
      addresses: [{ address: "127.0.0.1", family: 4 }],
    });
    assert(redir.status === 302, "pinned fetch does not auto-follow redirects");
    assert(seen.length === 1 && seen[0]?.url === "/redir", "only redirect request hit server");
    await redir.body?.cancel();

    // Regression: headers resolve without awaiting body; body still readable.
    // Old bug: await dispatcher.close() in finally deadlocked large streams.
    const big = await Promise.race([
      fetchPinnedOnce(new URL(`http://cdn.libria.fun:${port}/big.ts`), {
        headers: {},
        addresses: [{ address: "127.0.0.1", family: 4 }],
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("fetchPinnedOnce hung (dispatcher close deadlock)")), 3000),
      ),
    ]);
    assert(big.status === 200, "large segment returns headers without hang");
    const bigBuf = Buffer.from(await big.arrayBuffer());
    assert(bigBuf.length === 256 * 1024, "large segment body fully readable after headers");
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve())),
    );
  }
}

// ---------------------------------------------------------------------------
// Source: route wires pinned upstream; no bare fetch TOCTOU
// ---------------------------------------------------------------------------

function checkSource() {
  const routeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/proxy/hls/route.ts"),
    "utf8",
  );
  const policySrc = fs.readFileSync(
    path.join(process.cwd(), "src/lib/proxy/hls-policy.ts"),
    "utf8",
  );

  assert(/fetchHlsUpstream/.test(routeSrc), "route uses fetchHlsUpstream");
  assert(
    !/\bfetch\s*\(/.test(routeSrc),
    "route must not call bare fetch (TOCTOU)",
  );
  assert(
    !/assertResolvedPublic/.test(routeSrc),
    "route no longer uses assertResolvedPublic alone",
  );
  assert(/redirect:\s*["']manual["']/.test(policySrc), "policy fetch uses redirect:manual");
  assert(/createPinnedLookup|lookup:\s*createPinnedLookup/.test(policySrc), "policy pins DNS lookup");
  assert(/Host:\s*url\.host/.test(policySrc), "policy sets Host to logical url.host");
  assert(
    /responseWithDispatcherLifetime/.test(policySrc),
    "policy defers Agent.close until body settles (no close-before-read deadlock)",
  );
  assert(
    !/finally\s*\{\s*await\s+dispatcher\.close\(\)/.test(policySrc),
    "policy must not await dispatcher.close() in finally before body is read",
  );
}

async function main() {
  await checkResolve();
  await checkUpstreamRedirects();
  await checkPinnedHttp();
  checkSource();

  if (failed > 0) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log("\nall check-hls-dns-toctou checks passed");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

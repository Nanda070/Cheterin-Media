/**
 * Invariant checks for request-id + structured error observability MVP:
 *   - resolve / validate request ids
 *   - structuredLog emits JSON with level + msg
 *   - reportError logs + invokes registered reporter
 *   - apiErrorResponse sets body.requestId + x-request-id header
 *   - withApiErrorBoundary turns unexpected throws into structured 500s
 *   - instrumentation.ts optionally registerErrorReporter on DSN
 *   - at least N critical Route Handlers import api helpers
 *   - proxy.ts wires request id propagation (static)
 *   - no Sentry/vendor package required
 *
 * Usage (from apps/web): npx tsx scripts/check-observability.ts
 *                         npm run check:observability
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  REQUEST_ID_HEADER,
  apiErrorResponse,
  createRequestId,
  errorTrackingConfigured,
  getRequestId,
  isValidRequestId,
  registerErrorReporter,
  reportError,
  resolveRequestId,
  structuredLog,
  withApiErrorBoundary,
} from "../src/lib/observability";

let failed = 0;

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    failed += 1;
    process.stderr.write(`FAIL: ${msg}\n`);
  } else {
    process.stdout.write(`ok: ${msg}\n`);
  }
}

// ---------------------------------------------------------------------------
// request id helpers
// ---------------------------------------------------------------------------

assert(REQUEST_ID_HEADER === "x-request-id", "header name is x-request-id");
assert(isValidRequestId("abcd-efgh-ijkl"), "safe opaque id accepted");
assert(isValidRequestId("550e8400-e29b-41d4-a716-446655440000"), "uuid accepted");
assert(!isValidRequestId("short"), "too short rejected");
assert(!isValidRequestId("bad id with spaces!"), "unsafe chars rejected");
assert(!isValidRequestId("a".repeat(200)), "oversized rejected");
assert(!isValidRequestId(""), "empty rejected");
assert(!isValidRequestId(null), "null rejected");

const minted = createRequestId();
assert(isValidRequestId(minted), "createRequestId returns valid id");
assert(resolveRequestId("keep-this-id-ok") === "keep-this-id-ok", "keeps valid inbound");
assert(resolveRequestId("nope!") !== "nope!", "rejects invalid inbound");
assert(isValidRequestId(resolveRequestId("nope!")), "invalid inbound → new valid id");

const fakeReq = new Request("http://127.0.0.1/api/x", {
  headers: { [REQUEST_ID_HEADER]: "client-sent-request-id" },
});
assert(getRequestId(fakeReq) === "client-sent-request-id", "getRequestId reads header");

// ---------------------------------------------------------------------------
// structured log + reporter
// ---------------------------------------------------------------------------

let logged = "";
const origError = console.error;
const origWarn = console.warn;
const origLog = console.log;
console.error = (msg?: unknown) => {
  logged = String(msg);
};
console.warn = () => {};
console.log = () => {};

try {
  structuredLog("error", "unit-log", { requestId: "rid-1", route: "/api/x" });
  const parsed = JSON.parse(logged) as {
    level: string;
    msg: string;
    requestId: string;
    route: string;
    ts: string;
  };
  assert(parsed.level === "error", "structuredLog level=error");
  assert(parsed.msg === "unit-log", "structuredLog msg");
  assert(parsed.requestId === "rid-1", "structuredLog requestId");
  assert(parsed.route === "/api/x", "structuredLog route");
  assert(typeof parsed.ts === "string" && parsed.ts.length > 10, "structuredLog ts");

  let reported = 0;
  registerErrorReporter(() => {
    reported += 1;
  });
  reportError({
    message: "boom",
    requestId: "rid-2",
    error: new Error("cause"),
    status: 500,
  });
  assert(reported === 1, "reportError invokes registered reporter");
  const errParsed = JSON.parse(logged) as { msg: string; err: { message: string } };
  assert(errParsed.msg === "boom", "reportError structured-logs message");
  assert(errParsed.err?.message === "cause", "reportError serializes Error");

  registerErrorReporter(null);
  reported = 0;
  reportError({ message: "no-reporter" });
  assert(reported === 0, "cleared reporter is not called");
} finally {
  console.error = origError;
  console.warn = origWarn;
  console.log = origLog;
}

// ---------------------------------------------------------------------------
// env: tracking configured (DSN presence only — no vendor load)
// ---------------------------------------------------------------------------

const prevSentry = process.env.SENTRY_DSN;
const prevTrack = process.env.ERROR_TRACKING_DSN;
delete process.env.SENTRY_DSN;
delete process.env.ERROR_TRACKING_DSN;
assert(!errorTrackingConfigured(), "no DSN → not configured");
process.env.SENTRY_DSN = "https://example@o0.ingest.sentry.io/0";
assert(errorTrackingConfigured(), "SENTRY_DSN → configured");
delete process.env.SENTRY_DSN;
process.env.ERROR_TRACKING_DSN = "https://hooks.example/ingest";
assert(errorTrackingConfigured(), "ERROR_TRACKING_DSN → configured");
if (prevSentry === undefined) delete process.env.SENTRY_DSN;
else process.env.SENTRY_DSN = prevSentry;
if (prevTrack === undefined) delete process.env.ERROR_TRACKING_DSN;
else process.env.ERROR_TRACKING_DSN = prevTrack;

// ---------------------------------------------------------------------------
// apiErrorResponse + withApiErrorBoundary
// ---------------------------------------------------------------------------

async function checkApiError() {
  const apiReq = new Request("http://127.0.0.1/api/demo", {
    method: "POST",
    headers: { [REQUEST_ID_HEADER]: "api-error-rid-001" },
  });

  console.error = () => {};
  try {
    const res500 = apiErrorResponse(apiReq, {
      error: "internal",
      status: 500,
      cause: new Error("db"),
      log: false,
    });
    assert(res500.status === 500, "apiErrorResponse 500 status");
    assert(
      res500.headers.get(REQUEST_ID_HEADER) === "api-error-rid-001",
      "500 header request id",
    );
    const body500 = (await res500.json()) as { error: string; requestId: string };
    assert(body500.error === "internal", "500 body error");
    assert(body500.requestId === "api-error-rid-001", "500 body requestId");

    const res400 = apiErrorResponse(apiReq, {
      error: "bad_request",
      status: 400,
      issues: [{ path: ["x"], message: "required" }],
      log: false,
    });
    assert(res400.status === 400, "apiErrorResponse 400 status");
    assert(
      res400.headers.get(REQUEST_ID_HEADER) === "api-error-rid-001",
      "400 header request id",
    );
    const body400 = (await res400.json()) as {
      error: string;
      requestId: string;
      issues: unknown[];
    };
    assert(body400.error === "bad_request", "400 body error");
    assert(body400.requestId === "api-error-rid-001", "400 body requestId");
    assert(
      Array.isArray(body400.issues) && body400.issues.length === 1,
      "400 body issues",
    );

    const wrapped = withApiErrorBoundary("/api/demo", async () => {
      throw new Error("unexpected-route");
    });
    const wrapRes = await wrapped(
      new Request("http://127.0.0.1/api/demo", {
        headers: { [REQUEST_ID_HEADER]: "wrap-rid-0001" },
      }),
    );
    assert(wrapRes.status === 500, "withApiErrorBoundary → 500");
    assert(
      wrapRes.headers.get(REQUEST_ID_HEADER) === "wrap-rid-0001",
      "withApiErrorBoundary request id header",
    );
    const wrapBody = (await wrapRes.json()) as { error: string; requestId: string };
    assert(wrapBody.error === "internal", "withApiErrorBoundary body error");
    assert(wrapBody.requestId === "wrap-rid-0001", "withApiErrorBoundary body requestId");

    const okWrapped = withApiErrorBoundary("/api/demo", async () =>
      Response.json({ ok: true }),
    );
    const okRes = await okWrapped(new Request("http://127.0.0.1/api/demo"));
    assert(okRes.status === 200, "withApiErrorBoundary passes through success");
  } finally {
    console.error = origError;
  }
}

// ---------------------------------------------------------------------------
// proxy wiring (static) + package scripts / no vendor dep + route adoption
// ---------------------------------------------------------------------------

const webRoot = join(__dirname, "..");
const proxyPath = join(webRoot, "src", "proxy.ts");
assert(existsSync(proxyPath), "src/proxy.ts exists");
const proxySrc = readFileSync(proxyPath, "utf8");
assert(/resolveRequestId/.test(proxySrc), "proxy.ts uses resolveRequestId");
assert(/REQUEST_ID_HEADER/.test(proxySrc), "proxy.ts uses REQUEST_ID_HEADER");
assert(
  /request:\s*\{\s*headers:\s*requestHeaders/.test(proxySrc),
  "proxy.ts forwards request id into request headers",
);
assert(
  /observability\/request-id/.test(proxySrc),
  "proxy.ts imports observability request-id",
);

const obsDir = join(webRoot, "src", "lib", "observability");
assert(existsSync(join(obsDir, "index.ts")), "observability index exists");
assert(existsSync(join(obsDir, "request-id.ts")), "request-id module exists");
assert(existsSync(join(obsDir, "log.ts")), "log module exists");
assert(existsSync(join(obsDir, "report-error.ts")), "report-error module exists");
assert(existsSync(join(obsDir, "api-error.ts")), "api-error module exists");
assert(
  /withApiErrorBoundary/.test(readFileSync(join(obsDir, "api-error.ts"), "utf8")),
  "api-error exports withApiErrorBoundary",
);
assert(
  /withApiErrorBoundary/.test(readFileSync(join(obsDir, "index.ts"), "utf8")),
  "observability index re-exports withApiErrorBoundary",
);

const instrPath = join(webRoot, "src", "instrumentation.ts");
assert(existsSync(instrPath), "src/instrumentation.ts exists");
const instrSrc = readFileSync(instrPath, "utf8");
assert(/errorTrackingConfigured/.test(instrSrc), "instrumentation checks DSN via errorTrackingConfigured");
assert(/registerErrorReporter/.test(instrSrc), "instrumentation calls registerErrorReporter");
assert(
  /SENTRY_DSN|ERROR_TRACKING_DSN/.test(instrSrc) || /errorTrackingConfigured/.test(instrSrc),
  "instrumentation is DSN-gated",
);
assert(
  !/from\s+["']@sentry\//.test(instrSrc) && !/import\s*\(\s*["']@sentry\//.test(instrSrc),
  "instrumentation does not import vendor SDK",
)

const MIN_ROUTE_IMPORTS = 5;
const apiRoot = join(webRoot, "src", "app", "api");
const helperImportRe =
  /from\s+["']@\/lib\/observability["']|apiErrorResponse|withApiErrorBoundary/;

function walkRouteFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walkRouteFiles(full, out);
    else if (name === "route.ts") out.push(full);
  }
  return out;
}

const wiredRoutes = walkRouteFiles(apiRoot).filter((file) =>
  helperImportRe.test(readFileSync(file, "utf8")),
);
assert(
  wiredRoutes.length >= MIN_ROUTE_IMPORTS,
  `at least ${MIN_ROUTE_IMPORTS} Route Handlers import observability helpers (found ${wiredRoutes.length})`,
);
for (const rel of [
  "auth/otp/send/route.ts",
  "auth/passkey/login/verify/route.ts",
  "jobs/cron/route.ts",
  "proxy/hls/route.ts",
  "admin/db/restore/route.ts",
]) {
  const p = join(apiRoot, ...rel.split("/"));
  assert(
    existsSync(p) && helperImportRe.test(readFileSync(p, "utf8")),
    `critical route wired: ${rel}`,
  );
}

const pkg = JSON.parse(readFileSync(join(webRoot, "package.json"), "utf8")) as {
  dependencies?: Record<string, string>;
  scripts?: Record<string, string>;
};
assert(!pkg.dependencies?.["@sentry/nextjs"], "no @sentry/nextjs dependency required");
assert(!pkg.dependencies?.["@sentry/node"], "no @sentry/node dependency required");
assert(
  Boolean(pkg.scripts?.["check:observability"]?.includes("check-observability")),
  "package.json has check:observability script",
);
assert(
  Boolean(pkg.scripts?.["check:invariants"]?.includes("check-observability")),
  "check:invariants includes observability",
);

void checkApiError().then(() => {
  if (failed > 0) {
    console.error(`\n${failed} check(s) failed`);
    process.exit(1);
  }
  console.log(`\nall observability checks passed (${wiredRoutes.length} routes wired)`);
});

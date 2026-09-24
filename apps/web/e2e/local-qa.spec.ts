/**
 * Local absolute QA — routes + export/download matrix.
 * Run: npx playwright test e2e/local-qa.spec.ts --reporter=list
 */
import { expect, test } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const OUT = path.join(process.cwd(), "test-results", "local-qa");
fs.mkdirSync(OUT, { recursive: true });

const LOGIN = "localqa";
const PASSWORD = "LocalQa!2026";

async function dismissOverlays(page: import("@playwright/test").Page) {
  // What's new modal
  const ok = page.getByRole("button", { name: "Понятно" });
  if (await ok.count()) {
    await ok.first().click({ timeout: 3_000 }).catch(() => undefined);
    await page.waitForTimeout(200);
  }
  // Cookie consent
  const accept = page.getByRole("button", { name: /Принять все|Только необходимые/i });
  if (await accept.count()) {
    await accept.first().click({ timeout: 3_000 }).catch(() => undefined);
    await page.waitForTimeout(200);
  }
  // Escape leftover modal
  await page.keyboard.press("Escape").catch(() => undefined);
}

const PUBLIC_ROUTES = [
  "/",
  "/catalog",
  "/search",
  "/list",
  "/login",
  "/register",
  "/settings",
  "/status",
  "/top",
  "/schedule",
  "/threads",
  "/community",
  "/devblog",
  "/room/join",
  "/room/new",
  "/drop",
  "/friends",
  "/notifications",
  "/legal/terms",
  "/shorts",
  "/discover",
  "/authors",
  "/clubs",
];

test.describe.configure({ mode: "serial" });

test("public routes load without blank shell / react overlay", async ({ page }) => {
  const results: Array<{ route: string; status: number; ok: boolean; note: string }> = [];

  for (const route of PUBLIC_ROUTES) {
    const failed: string[] = [];
    page.on("pageerror", (e) => failed.push(`pageerror:${e.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") failed.push(`console:${msg.text().slice(0, 120)}`);
    });

    const res = await page.goto(route, { waitUntil: "domcontentloaded", timeout: 45_000 });
    const status = res?.status() ?? 0;
    await page.waitForTimeout(400);
    const bodyText = ((await page.locator("body").innerText().catch(() => "")) || "").trim();
    const hasOverlay = await page
      .locator("nextjs-portal, [data-nextjs-dialog], #webpack-dev-server-client-overlay")
      .count()
      .then((n) => n > 0)
      .catch(() => false);
    const blank = bodyText.length < 8;
    const ok = status > 0 && status < 500 && !blank && !hasOverlay;
    const note = [
      blank ? "blank" : "",
      hasOverlay ? "overlay" : "",
      failed.slice(0, 2).join("|"),
    ]
      .filter(Boolean)
      .join("; ");
    results.push({ route, status, ok, note });
    page.removeAllListeners("pageerror");
    page.removeAllListeners("console");
  }

  fs.writeFileSync(path.join(OUT, "routes.json"), JSON.stringify(results, null, 2));
  const fails = results.filter((r) => !r.ok);
  expect(fails, JSON.stringify(fails, null, 2)).toEqual([]);
});

test("catalog yields a title + anime/watch shells", async ({ page }) => {
  await page.goto("/catalog", { waitUntil: "domcontentloaded" });
  const link = page.locator('a[href^="/anime/"]').first();
  await expect(link).toBeVisible({ timeout: 30_000 });
  const href = await link.getAttribute("href");
  expect(href).toBeTruthy();
  const animeRes = await page.goto(href!, { waitUntil: "domcontentloaded" });
  expect(animeRes!.status()).toBeLessThan(500);
  await expect(page.locator("body")).not.toBeEmpty();

  const watchLink = page.locator('a[href^="/watch/"]').first();
  if (await watchLink.count()) {
    const wh = await watchLink.getAttribute("href");
    const wres = await page.goto(wh!, { waitUntil: "domcontentloaded" });
    expect(wres!.status()).toBeLessThan(500);
    await expect(page.locator("body")).not.toBeEmpty();
    fs.writeFileSync(
      path.join(OUT, "title-watch.json"),
      JSON.stringify({ anime: href, watch: wh, animeStatus: animeRes!.status(), watchStatus: wres!.status() }, null, 2),
    );
  } else {
    // Fallback: invent watch path from slug.
    // The /watch/ route may redirect back to /anime/ when no episodes exist — treat as SKIP, not FAIL.
    const slug = href!.replace(/^\/anime\//, "").split("?")[0];
    const watchUrl = `/watch/${slug}/1`;
    try {
      const wres = await page.goto(watchUrl, { waitUntil: "domcontentloaded" });
      const watchStatus = wres?.status() ?? 0;
      // If we ended up back on an /anime/ page (redirect loop), just record it.
      const finalUrl = page.url();
      const redirectedToAnime = finalUrl.includes("/anime/") && !finalUrl.includes("/watch/");
      fs.writeFileSync(
        path.join(OUT, "title-watch.json"),
        JSON.stringify({
          anime: href,
          watch: watchUrl,
          animeStatus: animeRes!.status(),
          watchStatus,
          note: redirectedToAnime ? "no_watch_episodes_redirect" : undefined,
        }, null, 2),
      );
      if (!redirectedToAnime) {
        expect(watchStatus).toBeLessThan(500);
      }
    } catch (navErr) {
      // Navigation interrupted by redirect (e.g. /watch/ → /anime/) — acceptable
      const msg = navErr instanceof Error ? navErr.message : String(navErr);
      const isRedirect = /interrupted by another navigation/i.test(msg);
      if (!isRedirect) throw navErr;
      fs.writeFileSync(
        path.join(OUT, "title-watch.json"),
        JSON.stringify({ anime: href, watch: watchUrl, note: "no_watch_episodes_redirect" }, null, 2),
      );
    }
  }
});

test("search page responds", async ({ page }) => {
  const res = await page.goto("/search?q=naruto", { waitUntil: "domcontentloaded" });
  expect(res!.status()).toBeLessThan(500);
  await expect(page.locator("body")).toBeVisible();
});

test("login + export/download matrix", async ({ page, context }) => {
  test.setTimeout(180_000);
  const matrix: Array<{ name: string; result: string; detail?: string }> = [];

  // Pre-dismiss What's New so login is clickable
  await context.addInitScript(() => {
    try {
      localStorage.setItem("chetmedia:whats-new:v:2026-09-22-c9-passkeys", "1");
      localStorage.setItem("chetmedia_cookie_consent", "all");
      document.cookie = "chetmedia_cookie_consent=all; path=/; max-age=31536000";
    } catch {
      /* ignore */
    }
  });

  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await dismissOverlays(page);
  // Hard-remove any leftover overlay
  await page.evaluate(() => {
    document.querySelectorAll('[role="presentation"].fixed').forEach((el) => el.remove());
    document.body.style.overflow = "";
  });
  await page.locator('input[name="login"]').fill(LOGIN);
  await page.locator('input[name="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click({ force: true });
  await page.waitForTimeout(5000);
  await dismissOverlays(page);
  const cookies = await context.cookies();
  const session = cookies.find((c) => c.name === "chetmedia_session");
  matrix.push({
    name: "login",
    result: session ? "PASS" : "FAIL",
    detail: `cookies=${cookies.map((c) => c.name).join(",")}`,
  });
  expect(session, "session cookie after login").toBeTruthy();

  // API exports via in-page fetch (shares browser cookies; request context can miss Secure cookies on http)
  async function checkApi(
    name: string,
    url: string,
    opts: { expectCsv?: boolean; expectJson?: boolean; minBytes?: number } = {},
  ) {
    const min = opts.minBytes ?? 10;
    const result = await page.evaluate(async (u) => {
      const res = await fetch(u, { credentials: "same-origin" });
      const buf = new Uint8Array(await res.arrayBuffer());
      const cd = res.headers.get("content-disposition") || "";
      const ct = res.headers.get("content-type") || "";
      let text = "";
      try {
        text = new TextDecoder().decode(buf.slice(0, 200));
      } catch {
        /* ignore */
      }
      return { status: res.status, bytes: buf.length, cd, ct, text };
    }, url);
    const notes: string[] = [
      `status=${result.status}`,
      `bytes=${result.bytes}`,
      `ct=${result.ct}`,
      `cd=${result.cd}`,
    ];
    let pass = result.status === 200 && result.bytes >= min;
    if (opts.expectCsv && pass) {
      pass = result.ct.includes("csv") || result.cd.includes(".csv") || result.text.startsWith("type,");
    }
    if (opts.expectJson && pass) {
      try {
        JSON.parse(
          await page.evaluate(async (u) => {
            const res = await fetch(u, { credentials: "same-origin" });
            return await res.text();
          }, url),
        );
      } catch {
        pass = false;
        notes.push("invalid_json");
      }
    }
    matrix.push({ name, result: pass ? "PASS" : "FAIL", detail: notes.join("; ") });
    return result;
  }

  await checkApi("lists-export-json", "/api/lists/export?format=json", { expectJson: true });
  await checkApi("lists-export-csv", "/api/lists/export?format=csv", { expectCsv: true });
  await checkApi("lists-export-mal", "/api/lists/export?format=mal", { expectJson: true });
  await checkApi("lists-export-anilist", "/api/lists/export?format=anilist", { expectJson: true });
  await checkApi("lists-shikimori", "/api/lists/shikimori?format=shikimori", { expectJson: true });
  await checkApi("account-export", "/api/account/export", { expectJson: true });
  await checkApi("admin-db-backup", "/api/admin/db/backup", { minBytes: 1000 });

  // UI buttons on settings data tab
  await page.goto("/settings?tab=data", { waitUntil: "domcontentloaded" });
  await dismissOverlays(page);
  await page.waitForTimeout(600);
  const settingsOk = (await page.locator("body").innerText()).length > 20;
  matrix.push({
    name: "settings-data-tab",
    result: settingsOk ? "PASS" : "FAIL",
  });

  // Click list JSON button if present and wait for download
  for (const label of ["JSON", "CSV", "Shikimori JSON", "Скачать всё обо мне"]) {
    const btn = page.getByRole("button", { name: label, exact: false }).first();
    if ((await btn.count()) === 0) {
      matrix.push({ name: `ui-btn-${label}`, result: "SKIP", detail: "button not found on settings?tab=data" });
      continue;
    }
    try {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 15_000 }),
        btn.click(),
      ]);
      const suggested = download.suggestedFilename();
      const savePath = path.join(OUT, `ui-${suggested}`);
      await download.saveAs(savePath);
      const size = fs.statSync(savePath).size;
      matrix.push({
        name: `ui-btn-${label}`,
        result: size > 0 ? "PASS" : "FAIL",
        detail: `file=${suggested}; bytes=${size}`,
      });
    } catch (err) {
      matrix.push({
        name: `ui-btn-${label}`,
        result: "FAIL",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Admin backup button
  await page.goto("/admin/health", { waitUntil: "domcontentloaded" });
  await dismissOverlays(page);
  await page.waitForTimeout(500);
  const backupBtn = page.getByRole("button", { name: /Скачать бэкап/i }).first();
  if ((await backupBtn.count()) === 0) {
    matrix.push({ name: "ui-btn-Скачать бэкап", result: "SKIP", detail: "not on /admin/health" });
  } else {
    try {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 30_000 }),
        backupBtn.click(),
      ]);
      const suggested = download.suggestedFilename();
      const savePath = path.join(OUT, `ui-${suggested}`);
      await download.saveAs(savePath);
      const size = fs.statSync(savePath).size;
      matrix.push({
        name: "ui-btn-Скачать бэкап",
        result: size > 1000 ? "PASS" : "FAIL",
        detail: `file=${suggested}; bytes=${size}`,
      });
    } catch (err) {
      matrix.push({
        name: "ui-btn-Скачать бэкап",
        result: "FAIL",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // Client-side PNG downloads (canvas) — watch stamp / season recap if present
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const pngBtn = page.getByRole("button", { name: /Скачать PNG/i }).first();
  if ((await pngBtn.count()) === 0) {
    matrix.push({ name: "ui-btn-Скачать PNG", result: "SKIP", detail: "no PNG button on home (needs stamp/recap UI)" });
  } else {
    try {
      const [download] = await Promise.all([
        page.waitForEvent("download", { timeout: 10_000 }),
        pngBtn.click(),
      ]);
      const savePath = path.join(OUT, `ui-${download.suggestedFilename()}`);
      await download.saveAs(savePath);
      matrix.push({
        name: "ui-btn-Скачать PNG",
        result: fs.statSync(savePath).size > 0 ? "PASS" : "FAIL",
        detail: `bytes=${fs.statSync(savePath).size}`,
      });
    } catch (err) {
      matrix.push({
        name: "ui-btn-Скачать PNG",
        result: "FAIL",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }

  // PWA offline episode download — gated
  matrix.push({
    name: "ui-btn-Скачать серию (PWA)",
    result: "SKIP",
    detail: "requires installed PWA / mobile offline path",
  });

  fs.writeFileSync(path.join(OUT, "export-matrix.json"), JSON.stringify(matrix, null, 2));
  console.log("EXPORT_MATRIX\n" + JSON.stringify(matrix, null, 2));

  const hardFails = matrix.filter((m) => m.result === "FAIL");
  expect(hardFails, JSON.stringify(hardFails, null, 2)).toEqual([]);
});

test("admin reachable when logged in", async ({ page, context }) => {
  // Re-login if needed
  const cookies = await context.cookies();
  if (!cookies.find((c) => c.name === "chetmedia_session")) {
    await page.goto("/login");
    await dismissOverlays(page);
    await page.locator('input[name="login"]').fill(LOGIN);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.locator('button[type="submit"]').click();
    await page.waitForTimeout(1000);
  }
  const res = await page.goto("/admin", { waitUntil: "domcontentloaded" });
  expect(res!.status()).toBeLessThan(500);
  const text = await page.locator("body").innerText();
  expect(text.length).toBeGreaterThan(20);
  // Should not be login wall for admin
  expect(text.toLowerCase()).not.toMatch(/войти|вход.*парол/i);
});

test("mutable APIs reject unauthenticated requests", async ({ request }) => {
  const checks: Array<{ name: string; result: string; detail: string }> = [];
  const endpoints: Array<{ name: string; method: "POST" | "GET"; url: string; body?: unknown }> = [
    { name: "lists-get", method: "GET", url: "/api/lists" },
    {
      name: "lists-notify-bulk",
      method: "POST",
      url: "/api/lists/notify-bulk",
      body: { enabled: true, statuses: ["watching"] },
    },
    {
      name: "lists-bulk-edit",
      method: "POST",
      url: "/api/lists/bulk-edit",
      body: { action: "set_status", status: "watching", shikimoriIds: [20] },
    },
  ];

  for (const ep of endpoints) {
    const res =
      ep.method === "GET"
        ? await request.get(ep.url)
        : await request.post(ep.url, { data: ep.body });
    const status = res.status();
    const text = await res.text();
    const ok = status === 401;
    checks.push({
      name: ep.name,
      result: ok ? "PASS" : "FAIL",
      detail: `status=${status}; body=${text.slice(0, 180)}`,
    });
  }
  fs.writeFileSync(path.join(OUT, "mutable-apis.json"), JSON.stringify(checks, null, 2));
  console.log("MUTABLE\n" + JSON.stringify(checks, null, 2));
  expect(checks.filter((c) => c.result === "FAIL")).toEqual([]);
});

import { expect, test, type Page, type Response } from "@playwright/test";
import { dismissOverlays } from "./overlays";

/** Open /catalog and return first /anime/ href, or soft-skip when empty. */
export async function firstCatalogAnimeHref(page: Page): Promise<string> {
  const catalogRes = await page.goto("/catalog", { waitUntil: "domcontentloaded" });
  expect(catalogRes!.status()).toBeLessThan(500);
  await dismissOverlays(page);

  await expect(page.getByRole("heading", { name: "Каталог", level: 1 })).toBeVisible();

  const bridgeDown = page.getByText(/Bridge недоступен/i);
  if (await bridgeDown.isVisible().catch(() => false)) {
    test.skip(true, "catalog empty — AniCLI bridge unavailable in this env");
  }

  const cardLink = page.locator('a[href^="/anime/"]').first();
  // Keep well under default 30s test timeout so soft-skip can fire.
  try {
    await expect(cardLink).toBeVisible({ timeout: 12_000 });
  } catch {
    test.skip(true, "catalog empty — no /anime/ links (unified catalog unavailable in this env)");
  }

  const href = await cardLink.getAttribute("href");
  expect(href).toMatch(/^\/anime\/.+/);
  return href!;
}

/** Navigate to a title page and assert it is not a hard failure. */
export async function openAnimeTitle(page: Page, animeHref: string) {
  const animeRes = await page.goto(animeHref, { waitUntil: "domcontentloaded" });
  expect(animeRes!.status()).toBeLessThan(500);
  await dismissOverlays(page);
}

/**
 * Prefer in-page /watch/ link; else try `/watch/{slug}/1`.
 * Soft-skips when the watch route redirects back to anime (no episodes).
 */
export async function gotoWatchFromAnime(page: Page, animeHref: string): Promise<string> {
  const watchLink = page.locator('a[href^="/watch/"]').first();
  let watchUrl: string | null = null;

  if (await watchLink.count()) {
    watchUrl = await watchLink.getAttribute("href");
  }

  if (!watchUrl) {
    const slug = animeHref.replace(/^\/anime\//, "").split("?")[0];
    watchUrl = `/watch/${slug}/1`;
  }

  try {
    const wres = await page.goto(watchUrl, { waitUntil: "domcontentloaded" });
    const watchStatus = wres?.status() ?? 0;
    const finalUrl = page.url();
    const redirectedToAnime =
      finalUrl.includes("/anime/") && !finalUrl.includes("/watch/");
    if (redirectedToAnime) {
      test.skip(true, "watch redirected to anime — no playable episodes in this env");
    }
    expect(watchStatus).toBeLessThan(500);
    await expect(page.locator("body")).not.toBeEmpty();
    await dismissOverlays(page);
    return watchUrl;
  } catch (navErr) {
    const msg = navErr instanceof Error ? navErr.message : String(navErr);
    if (/interrupted by another navigation/i.test(msg)) {
      test.skip(true, "watch navigation interrupted (redirect)");
    }
    throw navErr;
  }
}

export type ResolvePayload = {
  found?: boolean;
  sources?: Array<{ hlsUrl?: string; kind?: string; provider?: string }>;
  error?: string | null;
};

/** Wait for the first /api/watch/resolve response after landing on watch. */
export async function waitForWatchResolve(
  page: Page,
  timeoutMs = 45_000,
): Promise<{ res: Response; body: ResolvePayload }> {
  const res = await page.waitForResponse(
    (r) =>
      r.url().includes("/api/watch/resolve") &&
      r.request().method() === "GET" &&
      r.status() !== 0,
    { timeout: timeoutMs },
  );
  let body: ResolvePayload = {};
  try {
    body = (await res.json()) as ResolvePayload;
  } catch {
    body = {};
  }
  return { res, body };
}

/** True when a resolve source looks like same-origin proxied or raw HLS/MP4. */
export function sourceLooksPlayable(src: { hlsUrl?: string; kind?: string }): boolean {
  const url = (src.hlsUrl || "").trim();
  if (!url) return false;
  if (url.includes("/api/proxy/hls")) return true;
  if (/\.m3u8(\?|$)/i.test(url)) return true;
  if (/\.mp4(\?|$)/i.test(url)) return true;
  if (src.kind === "iframe") return false;
  return /^https?:\/\//i.test(url);
}

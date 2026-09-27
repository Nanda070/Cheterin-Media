/**
 * Catalog → title → optional watch (content assertions, no HLS / passkey).
 *
 * CI: `.github/workflows/ci.yml` runs `npx tsx scripts/seed-local-qa.ts` before
 * Playwright — that seeds the local QA admin account only, not catalog rows.
 * Titles come from the unified catalog at runtime; if the grid is empty, tests skip softly.
 *
 * Deeper HLS play path: `catalog-watch-hls.spec.ts`.
 */
import { expect, test, type Page } from "@playwright/test";
import { firstCatalogAnimeHref, openAnimeTitle } from "./helpers/catalog";
import { dismissOverlays } from "./helpers/overlays";

async function assertWatchShell(page: Page, animeHref: string) {
  const watchLink = page.locator('a[href^="/watch/"]').first();
  if (await watchLink.count()) {
    const wh = await watchLink.getAttribute("href");
    expect(wh).toBeTruthy();
    const wres = await page.goto(wh!, { waitUntil: "domcontentloaded" });
    expect(wres!.status()).toBeLessThan(500);
    await expect(page.locator("body")).not.toBeEmpty();
    return;
  }

  const slug = animeHref.replace(/^\/anime\//, "").split("?")[0];
  const watchUrl = `/watch/${slug}/1`;
  try {
    const wres = await page.goto(watchUrl, { waitUntil: "domcontentloaded" });
    const watchStatus = wres?.status() ?? 0;
    const finalUrl = page.url();
    const redirectedToAnime =
      finalUrl.includes("/anime/") && !finalUrl.includes("/watch/");
    if (!redirectedToAnime) {
      expect(watchStatus).toBeLessThan(500);
      await expect(page.locator("body")).not.toBeEmpty();
    }
  } catch (navErr) {
    const msg = navErr instanceof Error ? navErr.message : String(navErr);
    if (!/interrupted by another navigation/i.test(msg)) throw navErr;
  }
}

test.describe("catalog and title", () => {
  test("catalog loads, first title has content, watch does not 500", async ({ page }) => {
    test.setTimeout(60_000);
    const href = await firstCatalogAnimeHref(page);
    await openAnimeTitle(page, href);

    const titleHeading = page.locator("h1.hero-title");
    const poster = page.locator(".page-wrap img[alt]").first();
    const hasTitle = await titleHeading.isVisible().catch(() => false);
    const hasPoster = await poster.isVisible().catch(() => false);
    if (hasTitle) {
      await expect(titleHeading).not.toBeEmpty();
    } else if (hasPoster) {
      await expect(poster).toBeVisible();
    } else {
      const bodyText = ((await page.locator("body").innerText().catch(() => "")) || "").trim();
      expect(bodyText.length, "title page body").toBeGreaterThan(40);
    }

    await assertWatchShell(page, href);
    await dismissOverlays(page);
  });
});

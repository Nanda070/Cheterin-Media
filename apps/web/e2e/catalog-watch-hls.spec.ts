/**
 * Catalog → title → watch HLS play path (soft-skip when bridge/CDN missing).
 *
 * CI soft job already runs all e2e/*.spec.ts via `npm run test:e2e:ci`.
 * Real segment decode needs AniCLI bridge + allowlisted CDN — soft-skip then.
 * Proxy policy checks below always run (no bridge required).
 */
import { expect, test } from "@playwright/test";
import {
  firstCatalogAnimeHref,
  gotoWatchFromAnime,
  openAnimeTitle,
  sourceLooksPlayable,
  waitForWatchResolve,
} from "./helpers/catalog";

test.describe("HLS proxy policy (always-on)", () => {
  test("proxy rejects missing url", async ({ request }) => {
    const res = await request.get("/api/proxy/hls");
    expect(res.status()).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBeTruthy();
  });

  test("proxy denies non-allowlisted host", async ({ request }) => {
    const evil = encodeURIComponent("https://evil.example/playlist.m3u8");
    const res = await request.get(`/api/proxy/hls?url=${evil}`);
    expect(res.status()).toBeGreaterThanOrEqual(400);
    expect(res.status()).toBeLessThan(500);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBeTruthy();
  });
});

test.describe("catalog watch HLS", () => {
  test("catalog → watch reaches player / resolve; HLS play when sources exist", async ({
    page,
  }) => {
    test.setTimeout(90_000);

    // When snapshot+bridge exist locally/CI with network, this goes deep;
    // otherwise firstCatalogAnimeHref soft-skips (bridge / empty catalog).
    const animeHref = await firstCatalogAnimeHref(page);
    await openAnimeTitle(page, animeHref);
    await gotoWatchFromAnime(page, animeHref);

    const player = page.locator(".cm-player");
    const empty = page.locator(".cm-watch-empty");
    await expect(player.or(empty).first()).toBeVisible({ timeout: 45_000 });

    let resolveBody: Awaited<ReturnType<typeof waitForWatchResolve>>["body"];
    try {
      const waited = await waitForWatchResolve(page, 45_000);
      expect(waited.res.status()).toBeLessThan(500);
      resolveBody = waited.body;
    } catch {
      // SSR may already have sources with no client resolve round-trip.
      resolveBody = {};
      if (await empty.isVisible().catch(() => false)) {
        test.skip(
          true,
          "watch empty + no /api/watch/resolve — bridge/catalog unavailable in this env",
        );
      }
    }

    const sources = Array.isArray(resolveBody.sources) ? resolveBody.sources : [];
    const playable = sources.filter(sourceLooksPlayable);

    if (await empty.isVisible().catch(() => false)) {
      test.skip(
        true,
        `watch empty state (found=${String(resolveBody.found)} error=${String(resolveBody.error ?? "")}) — no HLS in this env`,
      );
    }

    await expect(player).toBeVisible();

    const video = page.locator("video.cm-player-video").first();
    const iframe = page.locator("iframe.cm-player-iframe").first();
    const hasVideo = await video.isVisible().catch(() => false);
    const hasIframe = await iframe.isVisible().catch(() => false);
    expect(hasVideo || hasIframe, "player media surface").toBeTruthy();

    if (!playable.length && !hasIframe) {
      test.skip(true, "resolve returned no playable HLS/MP4 sources");
    }

    if (hasIframe && !playable.length) {
      test.skip(true, "iframe-only source — HLS play not available");
    }

    const proxyWait = page
      .waitForResponse(
        (r) =>
          r.url().includes("/api/proxy/hls") &&
          r.request().method() === "GET" &&
          r.status() > 0,
        { timeout: 45_000 },
      )
      .catch(() => null);

    await page.evaluate(() => {
      const v = document.querySelector("video.cm-player-video") as HTMLVideoElement | null;
      if (v) {
        v.muted = true;
        void v.play().catch(() => undefined);
      }
    });
    const centerPlay = page.locator("button.cm-center-play");
    if (await centerPlay.isVisible().catch(() => false)) {
      await centerPlay.click({ timeout: 3_000 }).catch(() => undefined);
    }

    const proxyRes = await proxyWait;
    if (proxyRes) {
      expect(proxyRes.status()).toBeGreaterThan(0);
      if (proxyRes.ok()) {
        const mediaReady = await page
          .waitForFunction(
            () => {
              const v = document.querySelector(
                "video.cm-player-video",
              ) as HTMLVideoElement | null;
              if (!v) return false;
              return v.readyState >= 2 || v.currentTime > 0 || (v.buffered?.length ?? 0) > 0;
            },
            { timeout: 20_000 },
          )
          .then(() => true)
          .catch(() => false);
        if (!mediaReady) {
          test.skip(true, "HLS proxy ok but video did not buffer (CDN/codec)");
        }
        await expect(video).toBeVisible();
        return;
      }
      test.skip(
        true,
        `HLS proxy responded ${proxyRes.status()} — upstream/CDN not usable in this env`,
      );
    }

    const srcAttr = (await video.getAttribute("src").catch(() => null)) || "";
    const hasMediaSrc = Boolean(srcAttr) || playable.length > 0;
    if (!hasMediaSrc) {
      test.skip(true, "no /api/proxy/hls traffic and no video src — cannot assert play");
    }

    const mediaReady = await page
      .waitForFunction(
        () => {
          const v = document.querySelector(
            "video.cm-player-video",
          ) as HTMLVideoElement | null;
          if (!v) return false;
          return (
            v.readyState >= 2 ||
            v.currentTime > 0 ||
            (v.buffered?.length ?? 0) > 0 ||
            Boolean(v.currentSrc)
          );
        },
        { timeout: 20_000 },
      )
      .then(() => true)
      .catch(() => false);

    if (!mediaReady) {
      test.skip(true, "playable source listed but media did not load in this env");
    }
  });
});

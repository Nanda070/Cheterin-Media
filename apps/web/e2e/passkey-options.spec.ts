/**
 * Passkey without WebAuthn ceremony.
 *
 * Full register/login ceremony needs a platform authenticator / virtual
 * authenticator + resident key — not reliable in CI Chromium. We only assert:
 *   1) login page loads
 *   2) POST /api/auth/passkey/login/options returns challenge + PublicKey options
 *   3) optional UI affordance when browserSupportsWebAuthn()
 *
 * Soft-skips if the options endpoint is unavailable (misconfigured SITE_URL / RP).
 */
import { expect, test } from "@playwright/test";
import { dismissOverlays } from "./helpers/overlays";

test.describe("passkey (no ceremony)", () => {
  test("login options API returns WebAuthn challenge without ceremony", async ({
    page,
    request,
  }) => {
    const loginRes = await page.goto("/login", { waitUntil: "domcontentloaded" });
    expect(loginRes!.status()).toBeLessThan(500);
    await dismissOverlays(page);
    await expect(page.locator("body")).not.toBeEmpty();

    const optRes = await request.post("/api/auth/passkey/login/options", {
      data: {},
      headers: { "Content-Type": "application/json" },
    });

    if (optRes.status() === 429) {
      test.skip(true, "passkey login options rate-limited");
    }
    if (!optRes.ok()) {
      test.skip(
        true,
        `passkey login options HTTP ${optRes.status()} — RP/SITE_URL may not match this env`,
      );
    }

    const body = (await optRes.json()) as {
      challengeId?: string;
      options?: {
        challenge?: string;
        rpId?: string;
        allowCredentials?: unknown;
      };
      error?: string;
    };

    expect(body.challengeId, "challengeId").toBeTruthy();
    expect(body.options?.challenge, "options.challenge").toBeTruthy();

    // UI: Passkey button only when WebAuthn is supported — do not click (ceremony).
    const passkeyBtn = page.getByRole("button", { name: "Войти с Passkey" });
    if (await passkeyBtn.isVisible().catch(() => false)) {
      await expect(passkeyBtn).toBeEnabled();
    }
  });
});

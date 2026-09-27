import type { Page } from "@playwright/test";

/** Dismiss What's new + cookie consent when present (best-effort). */
export async function dismissOverlays(page: Page) {
  const ok = page.getByRole("button", { name: "Понятно" });
  if (await ok.count()) {
    await ok.first().click({ timeout: 3_000 }).catch(() => undefined);
  }
  const accept = page.getByRole("button", { name: /Принять все|Только необходимые/i });
  if (await accept.count()) {
    await accept.first().click({ timeout: 3_000 }).catch(() => undefined);
  }
  await page.keyboard.press("Escape").catch(() => undefined);
}

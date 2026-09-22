import { expect, test } from "@playwright/test";

test.describe("smoke", () => {
  test("home loads", async ({ page }) => {
    const res = await page.goto("/");
    expect(res, "navigation response").toBeTruthy();
    expect(res!.status(), "home status").toBeLessThan(500);
    await expect(page.locator("body")).toBeVisible();
  });

  test("public status JSON is healthy-shaped", async ({ request }) => {
    const res = await request.get("/api/public?resource=status");
    expect(res.ok(), `status ${res.status()}`).toBeTruthy();
    const body = (await res.json()) as { overall?: string; siteOk?: boolean };
    expect(body.overall, "overall level").toMatch(/^(green|yellow|red)$/);
    expect(typeof body.siteOk).toBe("boolean");
  });
});

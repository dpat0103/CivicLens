import { expect, test } from "@playwright/test";

test("the home page says what CivicLens covers and links each section", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("New Jersey");
  await expect(page.getByText("municipalities", { exact: true })).toBeVisible();

  const nav = page.getByRole("navigation", { name: "Main" });
  for (const label of ["Towns", "Rankings", "Compare", "Ask", "Methodology"]) {
    await expect(nav.getByRole("link", { name: label })).toBeVisible();
  }
  await expect(nav.getByRole("link", { name: "Overview" })).toHaveCount(0);
  await expect(page.getByRole("contentinfo")).toContainText("NJ Department of Community Affairs");

  await page.getByRole("link", { name: "Montclair", exact: true }).click();
  await expect(page).toHaveURL(/\/report\/3401347500$/);
});

test("phones get a menu instead of a tab strip", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.locator("#mobile-nav").getByRole("link", { name: "Methodology" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Where the numbers come from");
  await expect(page.locator("#mobile-nav")).toHaveCount(0);
});

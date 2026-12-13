import { expect, test } from "@playwright/test";

test("town search never accepts a stale town and distinguishes duplicate names by county", async ({ page }) => {
  await page.goto("/");
  const search = page.getByRole("combobox", { name: "Search for a town" });
  await search.fill("Montclair");
  await expect(page.getByRole("option", { name: /Montclair/ })).toBeVisible();
  await search.fill("Washington Township");
  await expect(page.getByRole("option", { name: /Montclair/ })).toHaveCount(0);
  await expect(page.getByRole("option", { name: /Morris County/ })).toBeVisible();
  await search.press("ArrowUp");
  await expect(page.getByRole("option", { name: /Warren County/ })).toHaveAttribute("aria-selected", "true");
  await search.press("Enter");
  await expect(page).toHaveURL(/report\/3404177300$/);
});

test("the county map, dropdown and town list stay in sync", async ({ page }) => {
  await page.goto("/places");
  const essex = page.getByRole("button", { name: "Essex", exact: true });
  await essex.press("Enter");
  await expect(page.getByLabel("County", { exact: true })).toHaveValue("Essex");
  await expect(page.getByText("22 of 564")).toBeVisible();
  await expect(page.getByRole("link", { name: /Hoboken/ })).toHaveCount(0);
  await page.getByRole("searchbox").fill("Princeton");
  await page.getByRole("button", { name: "Clear filters" }).click();
  await expect(essex).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByRole("link", { name: /Princeton/ })).toHaveAttribute("href", "/report/3402160900");
});

test("a ranking range can be explored by keyboard without changing statewide ranks", async ({ page }) => {
  await page.goto("/rankings?metric=median_rent&county=Essex");
  const slider = page.getByRole("slider");
  await slider.press("ArrowRight");
  await expect(slider).toHaveValue("1");
  await expect(slider).toHaveAttribute("aria-valuetext", /in Essex County/);
  await page.getByRole("button", { name: "Value" }).click();
  await expect(page.getByRole("row").last()).toContainText("Montclair");
  await expect(page.getByRole("row").last().getByRole("cell").first()).toHaveText("4");
});

test("a suggested question returns its answer, source and retrieval details", async ({ page }) => {
  await page.goto("/ask");
  await page.getByRole("button", { name: /median rent in Montclair/ }).click();
  await expect(page.getByText(/Median Rent in Montclair was \$2,041 in 2023/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Montclair Median Rent/ })).toHaveAttribute("href", "/report/3401347500");
  await page.getByRole("button", { name: "Show retrieval trace" }).click();
  await expect(page.getByText(/sql:3401347500:median_rent/)).toBeVisible();
});

test("on phones the example comparison opens with aligned values and no page overflow", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/compare");
  await page.getByRole("link", { name: /Montclair & Bloomfield/ }).click();
  const row = page.getByRole("row", { name: /Median rent/ });
  await expect(row.getByRole("cell")).toHaveCount(2);
  await expect(row).toContainText("2020–2024");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});

test("the mobile menu closes on Escape and returns keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  const menu = page.getByRole("button", { name: "Menu" });
  await menu.click();
  await page.locator("#mobile-nav a").first().press("Escape");
  await expect(menu).toBeFocused();
  await expect(menu).toHaveAttribute("aria-expanded", "false");
});

test("a phone visitor can open the county map from the bottom of the directory", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/places");
  await page.getByRole("link", { name: "W", exact: true }).click();
  await page.getByRole("button", { name: "County map" }).click();
  await expect(page.getByRole("heading", { name: "Browse by county" })).toBeInViewport();
  await page.getByRole("button", { name: "Essex", exact: true }).press("Enter");
  await expect(page.getByRole("link", { name: /Bloomfield/ })).toBeInViewport();
});

test("narrow county ranges have distinct labels and capped rankings retain their limit", async ({ page }) => {
  await page.goto("/rankings?metric=unemployment_rate");
  const slider = page.getByRole("slider");
  for (let i = 0; i < 24; i++) {
    const description = await slider.getAttribute("aria-valuetext");
    const [low, high] = description!.split(" · ")[0].split(" – ");
    expect(parseFloat(high)).toBeGreaterThan(parseFloat(low));
    await slider.press("ArrowRight");
  }
  await page.goto("/rankings?metric=median_household_income");
  const first = page.getByRole("row").nth(1);
  await expect(first).toContainText("Census limit");
  await expect(first).toContainText("$250,000+");
});

test("Ask comparisons separate both towns and keep the question attached when editing", async ({ page }) => {
  await page.goto("/ask");
  await page.getByRole("button", { name: /Compare Hoboken and Camden/ }).click();
  await expect(page.getByText("Hoboken", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Camden", { exact: true }).first()).toBeVisible();
  await page.getByRole("textbox", { name: "Question" }).fill("What is the rent in Montclair?");
  await expect(page.getByRole("heading", { name: "Compare Hoboken and Camden" })).toBeVisible();
});

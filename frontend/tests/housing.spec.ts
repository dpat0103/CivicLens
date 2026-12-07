import { expect, test } from "@playwright/test";

test("the featured comparison restores its towns and shows aligned reporting periods", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Open the comparison" }).click();

  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /Montclair/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /Bloomfield/ })).toBeVisible();
  await expect(table.getByRole("row", { name: /Median rent/ })).toContainText("2015–2019");
  await expect(table.getByText("Growth Score")).toHaveCount(0);

  await page.getByRole("button", { name: "Remove Bloomfield" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Remove Montclair" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Remove Bloomfield" })).toHaveCount(0);
});

test("a town report explains housing costs and carries the town into Compare", async ({ page }) => {
  await page.goto("/report/3401347500");
  await expect(page.getByRole("heading", { name: "How affordable is it to live here?" })).toBeVisible();
  await expect(page.getByText(/Between 2015–2019 and 2020–2024/)).toBeVisible();
  await expect(page.getByText("36.0%").first()).toBeVisible();
  await page.getByRole("link", { name: "Compare with another town" }).click();
  await expect(page.getByRole("button", { name: "Remove Montclair" })).toBeVisible();
});

test("report cards compare five-year estimates only with non-overlapping periods", async ({ page }) => {
  await page.goto("/report/3401347500");

  // Median rent has estimates for 2015–2019 and 2020–2024: one change,
  // between periods that share no survey years.
  const rent = page.locator("article").filter({ has: page.getByRole("heading", { name: "Median Rent", exact: true }) });
  await expect(rent).toContainText("2020–2024");
  await expect(rent).toContainText("since 2015–2019");
  await expect(rent).not.toContainText("1 yr");

  // Median home value only reaches back to 2015–2019 at its latest of
  // 2019–2023, so there is no non-overlapping baseline to show.
  const home = page.locator("article").filter({ has: page.getByRole("heading", { name: "Median Home Value", exact: true }) });
  await expect(home).toContainText("No earlier non-overlapping estimate");

  // Annual county figures keep year-over-year changes.
  const employment = page.locator("article").filter({ has: page.getByRole("heading", { name: "Employment", exact: true }) });
  await expect(employment).toContainText("1 yr");
  await expect(employment).toContainText("Reported countywide");

  // Credited in the footer whatever its layout (#37 restyles it).
  await expect(page.getByRole("contentinfo")).toContainText(/Department of Community Affairs/);
});

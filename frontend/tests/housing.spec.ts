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
  await expect(page.getByRole("heading", { name: "Can people afford to rent here?" })).toBeVisible();
  await expect(page.getByText(/From 2015–2019 to 2020–2024, median rent/)).toBeVisible();
  await expect(page.getByText("36.0%").first()).toBeVisible();
  await page.getByRole("link", { name: "Compare with another town" }).click();
  await expect(page.getByRole("button", { name: "Remove Montclair" })).toBeVisible();
});

test("each indicator is ranked statewide and Census changes skip overlapping windows", async ({ page }) => {
  await page.goto("/report/3401347500");
  const rent = page.locator("li").filter({ has: page.getByRole("heading", { name: "Median rent", exact: true }) });
  await expect(rent).toContainText("4th of 15 NJ towns in 2019–2023");
  await expect(rent).toContainText("since 2015–2019");
  await expect(page.getByText(/1 yr|3 yr/)).toHaveCount(0);

  const employment = page.locator("li").filter({ has: page.getByRole("heading", { name: "Employment", exact: true }) });
  await expect(employment).toContainText("counties");
});

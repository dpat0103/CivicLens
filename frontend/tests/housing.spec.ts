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

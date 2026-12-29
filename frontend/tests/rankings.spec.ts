import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("rankings restore their county filter from the link and download as CSV", async ({ page }) => {
  await page.goto("/rankings?metric=median_rent&county=Essex");
  await expect(page.getByLabel("County")).toHaveValue("Essex");
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(1)).toContainText("Montclair");
  await expect(rows.nth(1)).toContainText("$2,041");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download CSV" }).click();
  const csv = await readFile((await (await download).path())!, "utf8");
  const lines = csv.trim().split("\n");
  expect(lines[0]).toBe("rank,town,county,fips,Median rent,period,census_cap");
  expect(lines[1]).toBe("4,Montclair,Essex,3401347500,2041,2019–2023,");
  expect(lines).toHaveLength(4);
});

test("countywide indicators are ranked by county", async ({ page }) => {
  await page.goto("/rankings");
  await page.getByLabel("Indicator").selectOption("employment");
  await expect(page).toHaveURL(/metric=employment/);
  await expect(page.getByRole("columnheader", { name: "County" })).toBeVisible();
  await expect(page.getByText("Essex County", { exact: true })).toBeVisible();
  await expect(page.getByLabel("County")).toHaveCount(0);
});

test("towns at a Census cap show the limit and share a rank", async ({ page }) => {
  await page.goto("/rankings?metric=median_household_income");
  await expect(page.getByText("2 towns are at the Census limit of $250,000+")).toBeVisible();
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows.nth(1)).toContainText("Tied for 1");
  await expect(rows.nth(1)).toContainText("$250,000+");
  await expect(rows.nth(2)).toContainText("Tied for 1");
  await expect(rows.nth(3)).not.toContainText("Tied");

  await page.goto("/report/3402160900");
  const income = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("heading", { name: "Median household income" }) });
  await expect(income).toContainText("$250,000+");
  await expect(income).toContainText("Tied for 1st");
  await expect(income).toContainText("The Census publishes only that the figure is beyond this limit.");
});

test("the map shades ranked towns and follows the county filter", async ({ page }) => {
  await page.goto("/rankings?metric=median_rent&county=Essex");
  const map = page.getByRole("img", { name: /Map of New Jersey towns shaded by Median rent/ });
  await expect(map.locator("path:has(title)")).toHaveCount(564);
  await expect(map.locator('path[opacity="1"]:has(title)')).toHaveCount(3);
  await expect(page.getByText("Not reported", { exact: true }).last()).toBeVisible();

  await map.locator("path", { hasText: "Montclair: $2,041" }).dispatchEvent("click");
  await expect(page).toHaveURL(/\/report\/3401347500/);
  await expect(page.getByRole("img", { name: "Location of Montclair in New Jersey" })).toBeVisible();
});

test("countywide indicators have no town map", async ({ page }) => {
  await page.goto("/rankings?metric=employment");
  await expect(page.getByRole("columnheader", { name: "County" })).toBeVisible();
  await expect(page.getByRole("img", { name: /Map of New Jersey towns/ })).toHaveCount(0);
});

test("a per-resident map names its unit and lists its classes", async ({ page }) => {
  await page.goto("/rankings?metric=housing_units_authorized");
  const map = page.getByRole("img", { name: /Map of New Jersey towns/ });
  await expect(map).toHaveAttribute("aria-label", /per 1,000 residents/);
  const figure = page.getByRole("figure").filter({ has: map });
  await expect(figure.getByText(/per 1,000 residents/)).toBeVisible();
  await expect(figure.getByRole("listitem").filter({ hasText: "or less" })).toHaveCount(1);
  await expect(figure.getByRole("listitem").filter({ hasText: /^Over [\d.]+$/ })).toHaveCount(1);
});

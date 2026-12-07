import { expect, test } from "@playwright/test";

const LINK = "/compare?fips=3401347500&fips=3401306260";

test("a shared comparison link shows progress while the API wakes up", async ({ page }) => {
  // Hold the restore request long enough to cross the "slow" threshold, the
  // way a sleeping Render instance does.
  const restoreUrls: string[] = [];
  await page.route("**/locations?**", async (route) => {
    restoreUrls.push(route.request().url());
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });

  await page.goto(LINK);
  await expect(page.getByRole("status")).toHaveText("Loading the towns in this link…");
  await expect(page.getByText("Add a town to start, or try Montclair and Bloomfield from the home page.")).toHaveCount(0);
  await expect(page.getByText(/is waking up/)).toBeVisible({ timeout: 6000 });

  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /Montclair/ })).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(/is waking up/)).toHaveCount(0);

  // Only the linked towns are requested, not all 564.
  expect(restoreUrls).toHaveLength(1);
  expect(restoreUrls[0]).toContain("fips=3401347500");
  expect(restoreUrls[0]).toContain("fips=3401306260");
});

test("an empty compare page invites a search", async ({ page }) => {
  await page.goto("/compare");
  await expect(page.getByText("Add a town to start, or try Montclair and Bloomfield from the home page.")).toBeVisible();
});

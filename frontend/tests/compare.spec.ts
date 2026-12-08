import { expect, test } from "@playwright/test";

const LINK = "/compare?fips=3401347500&fips=3401306260";

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a shared comparison link is rendered on the server", async ({ page }) => {
    await page.goto(LINK);
    await expect(page).toHaveTitle("Montclair vs Bloomfield | CivicLens");
    const table = page.getByRole("table");
    await expect(table.getByRole("columnheader", { name: /Montclair/ })).toBeVisible();
    await expect(table.getByRole("columnheader", { name: /Bloomfield/ })).toBeVisible();
    await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", /^Montclair and Bloomfield, New Jersey, compared/);
  });

  test("the town list is rendered on the server", async ({ page }) => {
    await page.goto("/places");
    await expect(page.getByRole("link", { name: /Montclair/ })).toBeVisible();
    await expect(page.getByText("15 of 15")).toBeVisible();
  });
});

test("a comparison changed in the browser shows progress while the API wakes up", async ({ page }) => {
  await page.goto(`${LINK}&fips=3401732250`);
  await expect(page.getByRole("table").getByRole("columnheader", { name: /Hoboken/ })).toBeVisible();

  // Hold the new comparison long enough to cross the "slow" threshold, the
  // way a sleeping Render instance does.
  const requests: string[] = [];
  await page.route("http://127.0.0.1:8008/compare?**", async (route) => {
    requests.push(route.request().url());
    await new Promise((resolve) => setTimeout(resolve, 5000));
    await route.continue();
  });
  await page.getByRole("button", { name: "Remove Hoboken" }).click();
  await expect(page).toHaveURL(LINK);
  await expect(page.getByRole("status")).toHaveText("Loading comparison…");
  await expect(page.getByText(/is waking up/)).toBeVisible({ timeout: 6000 });

  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /Bloomfield/ })).toBeVisible({ timeout: 10000 });
  await expect(table.getByRole("columnheader", { name: /Hoboken/ })).toHaveCount(0);
  await expect(page.getByText(/is waking up/)).toHaveCount(0);
  expect(requests).toHaveLength(1);
});

test("an empty compare page invites a search", async ({ page }) => {
  await page.goto("/compare");
  await expect(page.getByText("Add a town to start, or try Montclair and Bloomfield from the home page.")).toBeVisible();
});

test("the sitemap lists every town and town reports have a social card", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap.match(/\/report\/\d{10}</g)).toHaveLength(15);
  expect(sitemap).toContain("/report/3401347500</loc>");

  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("/sitemap.xml");

  const card = await request.get("/report/3401347500/opengraph-image");
  expect(card.status()).toBe(200);
  expect(card.headers()["content-type"]).toBe("image/png");
});

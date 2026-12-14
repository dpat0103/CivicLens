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
    await expect(page.getByText("564 of 564")).toBeVisible();
  });
});

test("a changed comparison loads from the release while the data API is unavailable", async ({ page }) => {
  const originRequests: string[] = [];
  await page.route("http://127.0.0.1:8008/**", async (route) => {
    originRequests.push(new URL(route.request().url()).pathname);
    await route.abort("connectionrefused");
  });
  await page.goto("/compare");

  const search = page.getByRole("combobox", { name: "Search for a town" });
  await search.fill("pRiNcEtOn");
  await expect(page.getByRole("option", { name: /Princeton/ })).toBeVisible();
  await search.press("Enter");
  await search.fill("Prince");
  await expect(page.getByRole("option", { name: /Princeton/ })).toHaveCount(0);
  await search.fill("teter");
  await expect(page.getByRole("option", { name: /Teterboro/ })).toBeVisible();

  const comparison = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/compare",
  );
  await search.press("Enter");
  const response = await comparison;
  expect(response.ok()).toBe(true);
  await expect(page).toHaveURL("/compare?fips=3402160900&fips=3400372480");

  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /Princeton/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /Teterboro/ })).toBeVisible();
  expect(originRequests).toEqual([]);
});

test("changing a shared selection shows progress while the comparison is pending", async ({ page }) => {
  await page.goto(LINK + "&fips=3401732250");
  const table = page.getByRole("table");
  await expect(table.getByRole("columnheader", { name: /Hoboken/ })).toBeVisible();

  let releaseRequest!: () => void;
  const pending = new Promise<void>((resolve) => { releaseRequest = resolve; });
  let requestCount = 0;
  await page.route("**/api/compare?**", async (route) => {
    requestCount += 1;
    await pending;
    await route.continue();
  });
  try {
    await page.getByRole("button", { name: "Remove Hoboken" }).click();
    await expect(page).toHaveURL(LINK);
    await expect(page.getByRole("status")).toHaveText("Loading comparison…");
  } finally {
    releaseRequest();
  }

  await expect(table.getByRole("columnheader", { name: /Bloomfield/ })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: /Hoboken/ })).toHaveCount(0);
  expect(requestCount).toBe(1);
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

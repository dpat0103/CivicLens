import { expect, test, type Page } from "@playwright/test";

const API = "http://127.0.0.1:8008";

async function askAndGet(page: Page, status: number, body: object, headers: Record<string, string> = {}) {
  await page.route(`${API}/ask`, (route) =>
    route.request().method() === "POST"
      ? route.fulfill({
          status,
          contentType: "application/json",
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Expose-Headers": "Retry-After",
            ...headers,
          },
          body: JSON.stringify(body),
        })
      : route.continue(),
  );
  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Question" }).fill("What is the median rent in Hoboken?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
}

test("a rate-limited question says how long to wait", async ({ page }) => {
  await askAndGet(page, 429, { detail: "Too many questions in a short time." }, { "Retry-After": "42" });
  await expect(page.getByText("Please wait about 42 seconds and ask again.")).toBeVisible();
});

test("questions are held to the API's length limit", async ({ page }) => {
  await askAndGet(page, 422, { detail: [{ type: "string_too_long", loc: ["body", "question"] }] });
  await expect(page.getByRole("textbox", { name: "Question" })).toHaveAttribute("maxlength", "300");
  await expect(page.getByText("Questions can be up to 300 characters.")).toBeVisible();
});

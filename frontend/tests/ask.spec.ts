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

test("a historical answer links its evidence and can start a follow-up", async ({ page }) => {
  await page.goto("/ask");
  const question = page.getByRole("textbox", { name: "Question" });
  await question.fill("What was the median rent in Hoboken in 2023?");
  await question.press("Enter");

  await expect(page.getByText(/\$2,689/)).toBeVisible();
  const evidence = page.getByRole("list", { name: "Sources for finding 1" });
  await expect(evidence.getByText("2023", { exact: true })).toBeVisible();
  await expect(evidence.getByRole("link", { name: "US Census ACS 5-Year Estimates" }))
    .toHaveAttribute("href", "https://www.census.gov/programs-surveys/acs");

  await page.getByRole("button", { name: "Ask about another year" }).click();
  await expect(question).toBeFocused();
  await expect(question).toHaveValue("What was the median rent in Hoboken in ");
  await question.press("End");
  await question.pressSequentially("2022");
  await question.press("Enter");
  await expect(page.getByRole("list", { name: "Sources for finding 1" }).getByText("2022", { exact: true }))
    .toBeVisible();
});

test("an ambiguous place can be clarified with the keyboard", async ({ page }) => {
  await page.goto("/ask");
  const question = page.getByRole("textbox", { name: "Question" });
  await question.fill("What is the population of Washington Township?");
  await question.press("Enter");

  const warren = page.getByRole("button", { name: /Warren County/ });
  await expect(page.getByRole("button", { name: /Morris County/ })).toBeVisible();
  await warren.focus();
  await warren.press("Enter");
  await expect(question).toBeFocused();
  await expect(page.getByText(/6,559/)).toBeVisible();
  await expect(page.getByRole("link", { name: /Warren County.*report/ }))
    .toHaveAttribute("href", "/report/3404177240");
});

test("an unsupported causal question shows the evidence limit", async ({ page }) => {
  await page.goto("/ask");
  await page.getByRole("textbox", { name: "Question" }).fill("Why are rents in Jersey City what they are?");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.getByText(/(?:cause|explain why|establish why)/i).first()).toBeVisible();
  await expect(page.getByText(/average commute/i)).toHaveCount(0);
});

test("a temporarily unavailable service preserves the question for retry", async ({ page }) => {
  await askAndGet(page, 503, { detail: "The assistant is unavailable." });
  await expect(page.getByText("Ask isn’t available right now. Town reports and comparisons still work."))
    .toBeVisible();
  await expect(page.getByRole("textbox", { name: "Question" })).toHaveValue("What is the median rent in Hoboken?");
  await expect(page.getByRole("button", { name: "Ask", exact: true })).toBeEnabled();
});

import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL, signIn, openFeesPage } from "./helpers";

// Read-only: the seeded school has one term, so the forecast says there is not enough history (integration tests
// check the figures and reviews).

test("the head teacher opens the forecast, which says when there is not enough history; no checks", async ({
  page,
}) => {
  await signIn(page, "head@example.test", `${SCHOOL.path}/fees/forecast`);
  await page.goto(`${SCHOOL.path}/fees`);
  await openFeesPage(page, "Forecast");
  await expect(page).toHaveURL(/\/fees\/forecast$/);
  await expect(page.getByRole("heading", { name: "Collection forecast" })).toBeVisible();
  // Between terms there is nothing left to forecast, and the page says that instead.
  await expect(
    page.getByText("Not enough history yet").or(page.getByText(/The term has ended/)),
  ).toBeVisible();
  // A menu still fading out would close the next one with it.
  await expect(page.getByRole("menu")).toHaveCount(0);
  // On a page from the menu, the menu's button has that page's name. Checks is not for the head teacher.
  await page
    .getByRole("navigation", { name: "Fees" })
    .getByRole("button", { name: /^Forecast/ })
    .click();
  await expect(page.getByRole("menuitem", { name: "Forecast" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("menuitem", { name: "Closing" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Checks" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.goto(`${SCHOOL.path}/fees/checks`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test.describe("as the accountant", () => {
  test.use({ storageState: ACCOUNTANT_AUTH });

  test("runs every finance check over the term", async ({ page }) => {
    await page.goto(`${SCHOOL.path}/fees/checks`);
    await expect(page.getByRole("heading", { name: "Finance checks" })).toBeVisible();
    for (const name of [
      "Same reference on two receipts",
      "Many voids by one person",
      "Receipts out of hours",
      "Mobile Money differences open over a day",
      "Large refunds",
      "A closed period reopened",
    ])
      await expect(page.getByText(name, { exact: true })).toBeVisible();
  });
});

test("teachers have no forecast", async ({ page }) => {
  await signIn(page, "teacher@example.test", SCHOOL.path);
  await page.goto(`${SCHOOL.path}/fees/forecast`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

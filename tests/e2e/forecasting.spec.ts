import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL, signIn, openFeesView } from "./helpers";

// Read-only: the seeded school has one term, so the forecast says there is not enough history (integration tests
// check the figures and reviews).

test("the head teacher opens the forecast, which says when there is not enough history; no checks", async ({
  page,
}) => {
  await signIn(page, "head@example.test", `${SCHOOL.path}/fees/forecast`);
  await page.goto(`${SCHOOL.path}/fees`);
  // Fees has five tabs, each with a menu of its pages (2026-12-01): Forecast is under Reports, Checks under Controls.
  await openFeesView(page, "Reports", "Forecast");
  await expect(page).toHaveURL(/\/fees\/forecast$/);
  await expect(page.getByRole("heading", { name: "Collection forecast" })).toBeVisible();
  // Between terms there is nothing left to forecast, and the page says that instead.
  await expect(
    page
      .getByText("Not enough history to forecast yet")
      .or(page.getByText(/The term has ended, so there is nothing to forecast/)),
  ).toBeVisible();
  // Hover again if the first one landed while the page was still settling (it flaked about 1 run in 5, 2026-12-02).
  const controls = page.getByRole("navigation", { name: "Fees" }).getByRole("link", { name: /^Controls/ });
  await expect(async () => {
    await page.mouse.move(0, 0);
    await controls.hover();
    await expect(page.getByRole("menuitem", { name: "Closing" })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await expect(page.getByRole("menuitem", { name: "Checks" })).toHaveCount(0);
  await page.goto(`${SCHOOL.path}/fees/checks`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

test.describe("as the accountant", () => {
  test.use({ storageState: ACCOUNTANT_AUTH });

  test("runs every finance check over the term", async ({ page }) => {
    await page.goto(`${SCHOOL.path}/fees/checks`);
    await expect(page.getByRole("heading", { name: "Finance checks" })).toBeVisible();
    for (const name of [
      "The same reference on two receipts",
      "Many receipts voided by one person",
      "Receipts recorded out of hours",
      "Mobile Money differences open over a day",
      "Large refunds",
      "A closed period reopened",
    ])
      await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  });
});

test("teachers have no forecast", async ({ page }) => {
  await signIn(page, "teacher@example.test", SCHOOL.path);
  await page.goto(`${SCHOOL.path}/fees/forecast`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

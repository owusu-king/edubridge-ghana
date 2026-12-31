import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, PLATFORM_AUTH, SCHOOL, signIn } from "./helpers";

// The date fields (2026-12-29). Read-only: nothing is saved.

test.describe("a date in a filter", () => {
  test.use({ storageState: ACCOUNTANT_AUTH });

  test("is chosen from the calendar, by mouse, keyboard or typing", async ({ page }) => {
    await page.goto(`${SCHOOL.path}/fees/payments?date=2026-09-14`);
    const day = page.getByRole("combobox", { name: "Day", exact: true });
    await expect(day).toHaveValue("14 Sept 2026");

    await day.click();
    const calendar = page.getByRole("dialog", { name: "September 2026" });
    await expect(calendar.getByRole("button", { name: "Monday, 14 September 2026" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await calendar.getByRole("button", { name: "Tuesday, 15 September 2026" }).click();
    await expect(page).toHaveURL(/date=2026-09-15$/);
    await expect(day).toHaveValue("15 Sept 2026");
    await expect(day).toBeFocused();

    // Down goes into the calendar; the arrows cross into the month before.
    await day.press("ArrowDown");
    await expect(page.getByRole("button", { name: "Tuesday, 15 September 2026" })).toBeFocused();
    await page.keyboard.press("PageUp");
    await expect(page.getByRole("button", { name: "Saturday, 15 August 2026" })).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/date=2026-08-16$/);

    // Typed, the day first. A day still to come cannot be chosen, and the page stays.
    await day.fill("16/9/2026");
    await expect(page).toHaveURL(/date=2026-09-16$/);
    await day.fill("1/1/2099");
    await day.press("Enter");
    await expect(day).toHaveAttribute("aria-invalid", "true");
    await expect(page).toHaveURL(/date=2026-09-16$/);
  });
});

test.describe("a month in a filter", () => {
  test.use({ storageState: PLATFORM_AUTH });

  test("is chosen the same way", async ({ page }) => {
    await page.goto("/admin/billing?month=2026-10");
    const month = page.getByRole("combobox", { name: "Month", exact: true });
    await expect(month).toHaveValue("October 2026");
    await month.click();
    const months = page.getByRole("dialog", { name: "2026" });
    await months.getByRole("button", { name: "September 2026" }).click();
    await expect(page).toHaveURL(/month=2026-09/);
    await expect(month).toHaveValue("September 2026");
  });
});

test("in a dialog, Escape closes the calendar and then the dialog; a mistake is kept and named", async ({
  page,
}) => {
  await signIn(page, "admin@example.test", `${SCHOOL.path}/students?add=1`);
  await page.goto(`${SCHOOL.path}/students?add=1`);
  const dialog = page.getByRole("dialog", { name: "Add a student" });
  const birth = dialog.getByRole("combobox", { name: /^Date of birth/ });
  await birth.click();
  await page.getByRole("combobox", { name: "Year" }).selectOption("2017");
  await page.getByRole("combobox", { name: "Month" }).selectOption("April");
  await page.getByRole("button", { name: "Sunday, 9 April 2017" }).click();
  await expect(birth).toHaveValue("9 Apr 2017");
  await expect(dialog.locator('input[name="dateOfBirth"]')).toHaveValue("2017-04-09");

  await birth.fill("30/2/2017");
  await birth.press("Tab");
  await expect(birth).toHaveValue("30/2/2017");
  await expect(birth).toHaveAttribute("aria-invalid", "true");

  await birth.click();
  await expect(page.getByRole("combobox", { name: "Year" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox", { name: "Year" })).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL } from "./helpers";

/**
 * The sidebar (2026-12-01): sections start open by role and stay as the person leaves them, quick find (Ctrl+K)
 * opens pages and records, and the sidebar narrows to icons. The accountant's session is shared, so every choice
 * made here is in this test's own browser context only.
 */
test.use({ storageState: ACCOUNTANT_AUTH });

test("the accountant's sidebar opens on Finance and remembers a section opened by hand", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const nav = page.getByRole("navigation", { name: "School" });
  await expect(nav.getByRole("link", { name: "Fees" })).toBeVisible();
  const operations = nav.getByRole("button", { name: "Operations" });
  await expect(operations).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "Library" })).toBeHidden();

  await operations.click();
  await expect(nav.getByRole("link", { name: "Library" })).toBeVisible();
  await page.reload();
  await expect(nav.getByRole("button", { name: "Operations" })).toHaveAttribute("aria-expanded", "true");
  await expect(nav.getByRole("link", { name: "Library" })).toBeVisible();
});

test("quick find opens a page by another name for it, and a student by name", async ({ page }) => {
  await page.goto(SCHOOL.path);
  await page.keyboard.press("Control+k");
  const find = page.getByRole("combobox", { name: /Find a page/ });
  await find.fill("debtors");
  await expect(page.getByRole("option", { name: /Owing/ })).toBeVisible();
  await find.press("Enter");
  await expect(page).toHaveURL(/\/fees\/owing$/);

  await page
    .getByRole("button", { name: /Find a page, student or receipt/ })
    .first()
    .click();
  await page.getByRole("combobox", { name: /Find a page/ }).fill("Abena Asante");
  const student = page.getByRole("option", { name: /Abena Asante/ });
  await expect(student).toBeVisible();
  await student.click();
  await expect(page.getByRole("heading", { level: 1, name: "Abena Asante" })).toBeVisible();
});

test("the sidebar narrows to icons and stays narrow", async ({ page }) => {
  await page.goto(SCHOOL.path);
  await page.getByRole("button", { name: "Narrow the sidebar to icons" }).click();
  const fees = page.getByRole("navigation", { name: "School" }).getByRole("link", { name: "Fees" });
  await expect(fees).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Show the full sidebar" })).toBeVisible();
  // Narrowed, a link shows its icon only; its name stays for assistive technology.
  await expect(fees).toHaveAccessibleName("Fees");
  await expect(fees).not.toContainText("Fees");
  await page.getByRole("button", { name: "Show the full sidebar" }).click();
  await expect(fees).toContainText("Fees");
});

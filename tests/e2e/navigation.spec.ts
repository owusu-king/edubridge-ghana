import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL } from "./helpers";

/**
 * The sidebar: a section's pages unfold under it, one section at a time (2026-12-31), the search (Ctrl+K)
 * opens pages and records, and the sidebar narrows to icons. The accountant's session is shared, so every choice
 * made here is in this test's own browser context only.
 */
test.use({ storageState: ACCOUNTANT_AUTH });

test("a section's pages unfold under it, one section at a time, and follow the page", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const nav = page.getByRole("navigation", { name: "School" });
  const finance = nav.getByRole("button", { name: "Finance" });
  const academics = nav.getByRole("button", { name: "Academics" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(finance).toHaveAttribute("aria-expanded", "false");
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveCount(0);

  // The menu stays as it is, and the keyboard keeps its place; a second press folds the section away.
  await finance.focus();
  await page.keyboard.press("Enter");
  await expect(nav.getByRole("link", { name: "Fees" })).toBeVisible();
  await expect(finance).toBeFocused();
  await expect(nav.getByRole("link", { name: "Home" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveCount(0);

  // On a page of a section the section is open, also after a reload.
  await finance.click();
  await nav.getByRole("link", { name: "Fees" }).click();
  await expect(page).toHaveURL(/\/fees/);
  await page.reload();
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveAttribute("aria-current", "page");

  // Opening another closes it, and its row then marks where the page is.
  await academics.click();
  await expect(academics).toHaveAttribute("aria-expanded", "true");
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveCount(0);
  await expect(finance).toHaveAttribute("aria-current", "true");

  // Reached another way, the page still opens its section.
  await nav.getByRole("link", { name: "Home" }).click();
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(academics).toHaveAttribute("aria-expanded", "false");
  await page.goBack();
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveAttribute("aria-current", "page");
});

test("the search opens a page by another name for it, and a student by name", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const search = page.getByRole("search", { name: "Search the school" });
  const box = search.getByRole("searchbox");
  const results = search.getByRole("list", { name: "Search results" });
  // It comes when asked for, with Ctrl+K or the round button at the foot of the sidebar.
  await expect(search).toHaveCount(0);
  await page.getByRole("button", { name: "Quick find" }).click();
  await expect(box).toBeFocused();
  await box.press("Escape");
  await page.keyboard.press("Control+k");
  await expect(box).toBeFocused();
  await box.fill("debtors");
  // Enter goes to the first match, and again opens it.
  await expect(results.getByRole("link", { name: /Owing/ })).toBeVisible();
  await box.press("Enter");
  await expect(results.getByRole("link").first()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/fees\/owing$/);

  await expect(box).toHaveValue("");
  await box.fill("Abena Asante");
  await results.getByRole("link", { name: /Abena Asante/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Abena Asante" })).toBeVisible();

  // Escape empties the line, and again hides the bar.
  await box.fill("zzzz");
  await expect(search.getByText("Nothing found.")).toBeVisible();
  await box.press("Escape");
  await expect(search.getByText("Nothing found.")).toHaveCount(0);
  await expect(box).toHaveValue("");
  await box.press("Escape");
  await expect(search).toHaveCount(0);
});

test("pointing at a student offers that student's page and fees", async ({ page }) => {
  await page.goto(`${SCHOOL.path}/students`);
  await page.keyboard.press("Control+k");
  const search = page.getByRole("search", { name: "Search the school" });
  // The page stays where it is.
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await search.getByRole("button", { name: "Point at something" }).click();
  await expect(page.getByText("Click something on the page")).toBeVisible();
  // The row's link does not open: it is only picked.
  await page.getByRole("link", { name: "Abena Asante" }).first().click();
  await expect(search.getByRole("button", { name: "Stop pointing at Abena Asante" })).toBeVisible();
  await expect(page).toHaveURL(/\/students$/);
  const results = search.getByRole("list", { name: "Search results" });
  await expect(results.getByRole("link", { name: /Abena Asante Student/ })).toBeVisible();
  await results.getByRole("link", { name: /Fees/ }).click();
  await expect(page).toHaveURL(/view=fees$/);
  await expect(page.getByRole("heading", { level: 1, name: "Abena Asante" })).toBeVisible();

  // Escape gives up pointing.
  await search.getByRole("button", { name: "Point at something" }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByText("Click something on the page")).toHaveCount(0);
  await expect(search.getByRole("searchbox")).toBeFocused();
});

test("the search bar stays as it was left, shown or hidden", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const bar = page.getByRole("search", { name: "Search the school" });
  await page.getByRole("button", { name: "Quick find" }).click();
  await expect(bar.getByRole("searchbox")).toBeFocused();
  await page.reload();
  await expect(bar).toBeInViewport();
  await bar.getByRole("button", { name: "Hide" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Quick find" })).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test("the sidebar narrows to icons, whose sections open in a menu", async ({ page }) => {
  await page.goto(`${SCHOOL.path}/fees`);
  const nav = page.getByRole("navigation", { name: "School" });
  await page.getByRole("button", { name: "Narrow the sidebar" }).click();
  await page.reload();
  await expect(page.getByRole("button", { name: "Show the full sidebar" })).toBeVisible();
  // Narrowed, a row shows its icon only; its name stays for assistive technology.
  const home = nav.getByRole("link", { name: "Home" });
  await expect(home).toBeVisible();
  await expect(home).not.toContainText("Home");
  await nav.getByRole("button", { name: "Finance" }).click();
  await expect(page.getByRole("menuitem", { name: "Fees" })).toHaveAttribute("aria-current", "page");
  await page.getByRole("menuitem", { name: "Finances" }).click();
  await expect(page).toHaveURL(/\/finance/);
  await page.getByRole("button", { name: "Show the full sidebar" }).click();
  await expect(nav.getByRole("link", { name: "Finances" })).toHaveAttribute("aria-current", "page");
});

test("the theme is chosen beside the person and kept on this device", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const theme = page.getByRole("button", { name: /^Theme:/ });
  await expect(theme).toHaveAccessibleName("Theme: System");
  await theme.click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(theme).toHaveAccessibleName("Theme: Dark");
  // The profile menu no longer carries it.
  await page.getByRole("button", { name: /^Profile:/ }).click();
  await expect(page.getByRole("menuitem", { name: "Your account" })).toBeVisible();
  await expect(page.getByRole("menuitemradio")).toHaveCount(0);
});

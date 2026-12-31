import { expect, test } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL } from "./helpers";

/**
 * The sidebar: one section at a time (2026-12-29), the search (Ctrl+K)
 * opens pages and records, and the sidebar narrows to icons. The accountant's session is shared, so every choice
 * made here is in this test's own browser context only.
 */
test.use({ storageState: ACCOUNTANT_AUTH });

test("the sidebar shows one section at a time, and follows the page", async ({ page }) => {
  await page.goto(SCHOOL.path);
  const nav = page.getByRole("navigation", { name: "School" });
  const finance = nav.getByRole("button", { name: "Finance", exact: true });
  const back = nav.getByRole("button", { name: "Finance, back to the full menu" });
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveCount(0);

  // By keyboard, the focus goes on from the row that undoes the last step.
  await finance.focus();
  await page.keyboard.press("Enter");
  await expect(back).toBeFocused();
  await expect(nav.getByRole("link", { name: "Home" })).toHaveCount(0);
  await page.keyboard.press("Enter");
  await expect(finance).toBeFocused();

  // On a page of a section the sidebar is in it, also after a reload; the full menu marks which one it is.
  await finance.click();
  await nav.getByRole("link", { name: "Fees" }).click();
  await expect(page).toHaveURL(/\/fees/);
  await page.reload();
  await expect(nav.getByRole("link", { name: "Fees" })).toHaveAttribute("aria-current", "page");
  await back.click();
  await expect(finance).toHaveAttribute("aria-current", "true");
  await nav.getByRole("link", { name: "Home" }).click();
  await expect(nav.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");

  // Reached another way, the page still brings its section.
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

test("the sidebar narrows to icons and stays narrow", async ({ page }) => {
  await page.goto(`${SCHOOL.path}/fees`);
  await page.getByRole("button", { name: "Narrow the sidebar" }).click();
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

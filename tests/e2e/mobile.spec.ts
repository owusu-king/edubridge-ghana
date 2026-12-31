import { expect, test } from "@playwright/test";
import { SCHOOL, signIn } from "./helpers";

test("navigates with the mobile drawer", async ({ page }) => {
  await signIn(page, "admin@example.test");
  await page.goto(`${SCHOOL.path}`);
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await drawer.getByRole("button", { name: "Administration" }).click();
  await drawer.getByRole("link", { name: "Members" }).click();
  await expect(drawer).toBeHidden();
  await expect(page).toHaveURL(`${SCHOOL.path}/members`);
  await expect(page.getByRole("heading", { level: 1, name: "Members" })).toBeVisible();
});

test("the Fees tabs scroll, and More stays in sight", async ({ page }) => {
  await signIn(page, "head@example.test", `${SCHOOL.path}/fees/reports`);
  await page.goto(`${SCHOOL.path}/fees/reports`);
  const nav = page.getByRole("navigation", { name: "Fees" });
  await expect(nav.getByRole("link", { name: "Reports" })).toBeInViewport({ ratio: 1 });
  const more = nav.getByRole("button", { name: "More" });
  await expect(more).toBeInViewport({ ratio: 1 });
  await more.click();
  await page.getByRole("menuitem", { name: "Fee items" }).click();
  await expect(page).toHaveURL(`${SCHOOL.path}/fees/items`);
  await expect(nav.getByRole("button", { name: /^Fee items/ })).toBeInViewport({ ratio: 1 });
});

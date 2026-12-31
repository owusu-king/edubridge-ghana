import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { chooseRowAction, SCHOOL, signIn, sidebarLink } from "./helpers";

test("teachers see classes and class teachers, without management controls", async ({ page }) => {
  await signIn(page, "teacher@example.test");
  await page.goto(SCHOOL.path);
  await (await sidebarLink(page, "Classes")).click();
  await expect(page.getByRole("heading", { level: 1, name: "Classes" })).toBeVisible();
  // One table for every level: Basic 4 has two classes, so each has its own row under the level.
  const classes = page.getByRole("table", { name: "Classes by level, in promotion order" });
  await expect(classes.getByRole("row", { name: /Basic 4A.*Yaw Boateng/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add class|More/ })).toHaveCount(0);
});

test("a head teacher adds, edits and archives a class", async ({ page }) => {
  const name = `Basic 5 ${randomUUID().slice(0, 4).toUpperCase()}`;
  await signIn(page, "head@example.test");
  await page.goto(`${SCHOOL.path}/classes`);
  await chooseRowAction(page, "level Basic 5", "Add class");
  const dialog = page.getByRole("dialog", { name: "Add class" });
  await expect(dialog.getByLabel("Class name")).toHaveValue("Basic 5");
  await expect(dialog.getByLabel("Campus")).toBeVisible();
  await dialog.getByLabel("Class name").fill(name);
  await dialog.getByRole("button", { name: "Add class" }).click();
  await expect(dialog).toBeHidden();

  const table = page.getByRole("table", { name: "Classes by level, in promotion order" });
  const row = table.getByRole("row", { name: new RegExp(name) });
  await expect(row.getByRole("cell", { name: "Not assigned" })).toBeVisible();

  await chooseRowAction(page, name, "Edit class");
  await page.getByRole("dialog").getByLabel("Class teacher").selectOption({ label: "Yaw Boateng" });
  await page.getByRole("dialog").getByRole("button", { name: "Save" }).click();
  await expect(row.getByRole("cell", { name: "Yaw Boateng" })).toBeVisible();

  await expect(page.getByRole("dialog")).toHaveCount(0);
  await chooseRowAction(page, name, "Archive class");
  await page.getByRole("dialog").getByRole("button", { name: "Archive class" }).click();
  // Archived classes leave the list, and are found again with the Archived filter.
  await expect(row).toHaveCount(0);
  await page.getByLabel("Which classes").selectOption("archived");
  await expect(row).toBeVisible();
  await page.getByLabel("Which classes").selectOption("all");
  await expect(row.getByText("Archived")).toBeVisible();

  // Duplicate names at the same campus are refused, with the typed values kept.
  await chooseRowAction(page, name, "Add class");
  await page.getByRole("dialog").getByLabel("Class name").fill(name.toLowerCase());
  await page.getByRole("dialog").getByRole("button", { name: "Add class" }).click();
  await expect(
    page.getByRole("dialog").getByText("A class with this name already exists at this campus."),
  ).toBeVisible();
});

test("a school without levels is offered the Ghanaian defaults", async ({ page }) => {
  await signIn(page, "owner@example.test");
  await page.goto("/s/adenta-hall/classes");
  await expect(page.getByText("No levels yet")).toBeVisible();
  await page.getByRole("button", { name: "Set up levels" }).click();
  await expect(page.getByRole("dialog").getByLabel("Junior High School")).toBeChecked();
});

test("the head teacher assigns a subject teacher and takes them off again", async ({ page }) => {
  await signIn(page, "head@example.test");
  await page.goto(`${SCHOOL.path}/classes/teaching`);
  await page.getByRole("button", { name: "Assign a teacher" }).click();
  const dialog = page.getByRole("dialog", { name: "Assign a teacher" });
  await dialog.getByLabel("Teacher", { exact: true }).selectOption({ label: "Yaw Boateng" });
  await dialog.getByLabel("Subject").selectOption({ label: "Social Studies" });
  await dialog.getByRole("checkbox", { name: /^JHS 1/ }).check();
  await dialog.getByRole("button", { name: "Assign", exact: true }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row").filter({ hasText: "Yaw Boateng" }).filter({ hasText: "Social Studies" });
  await expect(row).toContainText("JHS 1");
  await chooseRowAction(page, "Yaw Boateng, Social Studies", "Remove from JHS 1");
  await expect(row).toHaveCount(0);
});

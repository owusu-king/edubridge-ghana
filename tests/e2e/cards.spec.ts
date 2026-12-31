import { expect, test } from "@playwright/test";
import { SCHOOL, chooseFrom, openStudentTab, signIn } from "./helpers";

// Runs in order: the office issues a class's cards and makes the print file, then blocks a lost card and
// replaces it. Repeated runs find cards already issued, so each step accepts either state.
test.describe.configure({ mode: "serial" });

const STUDENT = "Abena Asante";

test("the office issues cards and downloads the print file", async ({ page }) => {
  await signIn(page, "admin@example.test", `${SCHOOL.path}/students`);
  await page.goto(`${SCHOOL.path}/students`);
  await chooseFrom(page, "More", "ID cards");
  await expect(page.getByRole("heading", { name: "ID cards", level: 1 })).toBeVisible();

  const issue = page.getByRole("button", { name: /^Issue \d+ cards?$/ });
  if (await issue.isVisible()) await issue.click();
  await expect(issue).toBeHidden();

  await page.getByRole("button", { name: "Print", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: /^Print ID cards for / });
  await dialog.getByRole("radio", { name: /^Whole class/ }).check();
  await dialog.getByRole("radio", { name: /^On A4 paper at school/ }).check();
  const download = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download" }).click();
  expect((await download).suggestedFilename()).toMatch(/^id-cards-.+\.pdf$/);
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Not printed yet")).toHaveCount(0);
});

test("a lost card is blocked and replaced on the student's page", async ({ page }) => {
  await signIn(page, "admin@example.test", `${SCHOOL.path}/students`);
  await page.goto(`${SCHOOL.path}/students?q=${encodeURIComponent(STUDENT)}`);
  await page.getByRole("link", { name: STUDENT }).first().click();
  await openStudentTab(page, "Records");
  await expect(page.getByRole("heading", { name: "ID card", exact: true })).toBeVisible();

  const block = page.getByRole("button", { name: `Block ${STUDENT}'s card` });
  const issue = page.getByRole("button", { name: "Issue a card" });
  await expect(block.or(issue)).toBeVisible();
  if (await issue.isVisible()) await issue.click();
  await block.click();
  const dialog = page.getByRole("dialog", { name: `Block ${STUDENT}'s card` });
  await dialog.getByLabel("Why").selectOption({ label: "Lost" });
  await dialog.getByRole("button", { name: "Block card" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole("list", { name: "Blocked cards" })
      .getByText(/: Lost/)
      .first(),
  ).toBeVisible();
  await expect(page.getByText("Not printed yet")).toBeVisible();
  await expect(block).toBeVisible();
});

test("a teacher is not offered ID cards", async ({ page }) => {
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/students`);
  await page.goto(`${SCHOOL.path}/students`);
  await expect(page.getByRole("button", { name: "More", exact: true })).toHaveCount(0);
  await page.goto(`${SCHOOL.path}/students/cards`);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});

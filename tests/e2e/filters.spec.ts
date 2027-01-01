import { expect, test } from "@playwright/test";
import { SCHOOL, signIn } from "./helpers";

test("a student opened straight after typing in the search opens, even on a slow connection", async ({
  page,
}) => {
  await signIn(page, "admin@example.test");
  await page.goto(`${SCHOOL.path}/students`);
  const student = page.getByRole("row").getByRole("link", { name: /Akua Owusu/ });
  await expect(student).toBeVisible();
  // The student's page takes longer to arrive than the search waits for typing to rest.
  await page.route(/\/students\/[0-9a-f-]{36}/, async (route) => {
    await new Promise((r) => setTimeout(r, 1500));
    await route.continue();
  });
  await page.getByRole("searchbox", { name: "Search by name or admission number" }).fill("Akua");
  await student.click();
  await expect(page.getByRole("heading", { level: 1, name: "Akua Owusu" })).toBeVisible();
  await expect(page).toHaveURL(/\/students\/[0-9a-f-]{36}$/);
});

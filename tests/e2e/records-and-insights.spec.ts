import { expect, test } from "@playwright/test";
import { SCHOOL, signIn } from "./helpers";

test("a head teacher registers a student while offline; it is sent when the connection returns", async ({
  page,
  context,
}) => {
  // Offline registration is a choice on the Add student form (2026-12-01; it had its own page before).
  const surname = `Offlineson${Date.now().toString(36)}`;
  await signIn(page, "head@example.test", `${SCHOOL.path}/students`);
  await page.goto(`${SCHOOL.path}/students`);
  await expect(page.getByRole("heading", { level: 1, name: "Students" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Add student" }).click();
  const form = page.getByRole("dialog", { name: "Add a student" });
  // With no connection, "Register offline" is already ticked.
  await expect(form.getByRole("checkbox", { name: /Register offline/ })).toBeChecked();
  await form.getByLabel("First name").fill("Esi");
  await form.getByLabel("Surname").fill(surname);
  await form.getByLabel("Sex").selectOption("female");
  await form.getByRole("button", { name: "Add student" }).click();
  await expect(form).toBeHidden();
  await expect(page.getByText(/kept on this device/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting to send (1)" })).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Registered just now" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(new RegExp(`Esi ${surname}, \\S+`))).toBeVisible();
  await expect(page.getByRole("heading", { name: /Waiting to send/ })).toHaveCount(0);

  // Entered again offline (say, on another device): the school asks before adding a second child of that name.
  await page.getByRole("button", { name: "Add student" }).click();
  await form.getByRole("checkbox", { name: /Register offline/ }).check();
  await form.getByLabel("First name").fill("Esi");
  await form.getByLabel("Surname").fill(surname);
  await form.getByLabel("Sex").selectOption("female");
  await form.getByRole("button", { name: "Add student" }).click();
  await expect(page.getByRole("heading", { name: "Already on record?" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Same child: discard" }).click();
  await expect(page.getByRole("heading", { name: "Already on record?" })).toHaveCount(0);
});

test("a class teacher saves marks while offline and they are sent later", async ({ page, context }) => {
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/assessment`);
  await page.goto(`${SCHOOL.path}/assessment`);
  await page.getByRole("link", { name: "Basic 4A" }).click();
  await page.getByRole("link", { name: "Enter Mathematics scores" }).click();
  const mark = page.getByLabel("Akua Owusu, Class score (out of 50)");
  // Wait for the sheet itself before the connection goes.
  await expect(mark).toBeVisible();
  await context.setOffline(true);
  await mark.fill("37");
  await page.getByRole("button", { name: "Save scores" }).click();
  await expect(page.getByText(/1 mark is waiting to send/)).toBeVisible();
  await expect(page.getByText(/waiting to send/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText(/waiting to send/)).toHaveCount(0, { timeout: 15_000 });
  await page.reload();
  await expect(page.getByLabel("Akua Owusu, Class score (out of 50)")).toHaveValue("37");
});

test("a head teacher asks another school for a child's records, sees insights and the assistant", async ({
  page,
}) => {
  await signIn(page, "head@example.test", `${SCHOOL.path}/students/transfers`);
  await page.goto(`${SCHOOL.path}/students/transfers`);
  await expect(page.getByRole("heading", { name: "Transfers", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Request records" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Current school").selectOption({ label: "Adenta Hall Academy" });
  await dialog.getByLabel("Child's first name").fill("Yaa");
  await dialog.getByLabel("Surname").fill("Asantewaa");
  await dialog.getByLabel("Guardian's mobile number").fill("024 555 0177");
  await dialog.getByRole("button", { name: "Send request" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row", { name: /Yaa Asantewaa/ });
  await expect(row).toContainText("Waiting for the family");
  await expect(row).toContainText("Adenta Hall Academy");

  await page.goto(`${SCHOOL.path}/insights`);
  await expect(page.getByRole("heading", { name: "Term by term" })).toBeVisible();
  const parts = page.getByRole("navigation", { name: "Insights" });
  await parts.getByRole("link", { name: "Results" }).click();
  await expect(page.getByRole("heading", { name: "Students to follow up" })).toBeVisible();
  await parts.getByRole("link", { name: "Outstanding work" }).click();
  await expect(page.getByRole("heading", { name: "Outstanding work" })).toBeVisible();
  // Head teachers may see fees, so the school's money by level is theirs too.
  await parts.getByRole("link", { name: "Money" }).click();
  await expect(page.getByRole("heading", { name: "Money" })).toBeVisible();

  await page.goto(`${SCHOOL.path}/assistant`);
  // The assistant is a paid service: off in this environment.
  await expect(page.getByText("Assistant is off")).toBeVisible();
  await expect(page.getByText(/AI is not switched on yet/)).toBeVisible();

  await page.goto("/account/devices");
  await expect(page.getByText("None signed in.")).toBeVisible();
});

test("anyone can check a learner record, without signing in", async ({ page }) => {
  await page.goto("/verify");
  await expect(page.getByRole("heading", { name: "Check a learner record" })).toBeVisible();
  await page.getByLabel("Or paste its contents").fill('{"format":"edubridge.learner-record","version":1}');
  await page.getByRole("button", { name: "Check record" }).click();
  await expect(page.getByText(/Not genuine\./)).toBeVisible();
});

test("the API answers device sign-in with the documented error format", async ({ request }) => {
  const index = await request.get("/api/v1");
  expect(index.status()).toBe(200);
  expect((await index.json()).routes.length).toBeGreaterThan(10);
  const bad = await request.post("/api/v1/auth/token", {
    data: { identifier: "head@example.test", password: "wrong password", deviceName: "Playwright" },
  });
  expect(bad.status()).toBe(401);
  expect((await bad.json()).error.code).toBe("invalid_credentials");
  const ok = await request.post("/api/v1/auth/token", {
    data: { identifier: "bursar@example.test", password: "edubridge-dev-only", deviceName: "Playwright" },
  });
  const body = await ok.json();
  // The accountant uses two-step verification in the seed, so a challenge comes back first.
  expect(body.token ?? body.challenge).toBeTruthy();
});

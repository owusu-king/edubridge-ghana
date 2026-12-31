import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL, signIn } from "./helpers";

// Runs in order: the office sets up a route and puts a child on it, the teacher on the bus marks the morning trip
// (some of it with no connection), the office puts the trip right, and the Accountant sets the fare. Names carry a
// marker so repeated runs do not collide.
test.describe.configure({ mode: "serial" });

const marker = Date.now().toString(36);
const route = `Route ${marker}`;
const stop = `Junction ${marker}`;

test("the office adds a route with a stop and puts a child on it", async ({ page }) => {
  await signIn(page, "admin@example.test", `${SCHOOL.path}/transport`);
  await page.goto(`${SCHOOL.path}/transport`);
  await page.getByRole("button", { name: "Add route", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add a route" });
  await add.getByLabel("Name").fill(route);
  await add.getByLabel("Vehicle").selectOption({ label: "Bus 1" });
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add).toBeHidden();
  await page.getByRole("link", { name: route }).click();
  await expect(page.getByRole("heading", { name: route })).toBeVisible();

  await page.getByRole("button", { name: "Add stop", exact: true }).click();
  const addStop = page.getByRole("dialog", { name: "Add a stop" });
  await addStop.getByLabel("Stop").fill(stop);
  await addStop.getByLabel("Morning time (optional)").fill("06:40");
  await addStop.getByRole("button", { name: "Save" }).click();
  await expect(addStop).toBeHidden();
  await expect(page.getByRole("cell", { name: stop, exact: true })).toBeVisible();

  await page.goto(`${SCHOOL.path}/transport/students`);
  await page.getByRole("button", { name: "Add rider", exact: true }).click();
  const assign = page.getByRole("dialog", { name: "Add a rider" });
  await assign.getByLabel("Student").selectOption({ label: "Abena Asante" });
  await assign.getByLabel("Stop").selectOption({ label: stop });
  await assign.getByLabel("Rides").selectOption({ label: "Both ways" });
  await assign.getByRole("button", { name: "Save" }).click();
  await expect(assign).toBeHidden();
  const row = page.getByRole("row").filter({ hasText: "Abena Asante" });
  await expect(row.getByText(route)).toBeVisible();
});

/** Opens this route's morning trip from the list, as staff on the bus do. */
async function openMorning(page: Page) {
  await page.goto(`${SCHOOL.path}/transport/trips`);
  await page.getByRole("link", { name: `${route}, morning, to school` }).click();
  await expect(page.getByRole("heading", { name: `${route} · Morning, to school` })).toBeVisible();
}

test("the teacher on the bus loses the connection, marks the trip, and it is sent when back", async ({
  page,
  context,
}) => {
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/transport/trips`);
  await openMorning(page);
  await expect(page.getByText("Saved for offline use")).toBeVisible({ timeout: 20_000 });
  const abena = page.getByRole("listitem").filter({ hasText: "Abena Asante" });

  // No connection: the trip still opens (from the service worker) and every mark is kept on the phone.
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: `${route} · Morning, to school` })).toBeVisible();
  await expect(page.getByText("No connection.")).toBeVisible();
  await page.getByRole("button", { name: "Abena Asante is on the bus" }).click();
  await expect(abena.getByText(/^On the bus since/)).toBeVisible();

  // A child who is not on the list is typed, for the office to match.
  await page.getByRole("button", { name: "Add a child" }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Child's name").fill(`Kojo ${marker}`);
  await add.getByRole("button", { name: `Use “Kojo ${marker}”` }).click();
  await add.getByRole("button", { name: "Yes, on the bus" }).click();
  const kojo = page.getByRole("listitem").filter({ hasText: `Kojo ${marker}` });
  await expect(kojo.getByText(/^On the bus since/)).toBeVisible();

  // Off by mistake: only getting off is cancelled, so she is still on the bus.
  await page.getByRole("button", { name: "Abena Asante is at school" }).click();
  await expect(abena.getByText(/^At school \d/)).toBeVisible();
  await page.getByRole("button", { name: "More for Abena Asante" }).click();
  await page.getByRole("menuitem", { name: "Cancel a mark" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel mark" }).click();
  await expect(abena.getByText(/^On the bus since/)).toBeVisible();

  // The trip cannot be finished while anyone is still on.
  await page.getByRole("button", { name: "Finish trip" }).click();
  const still = page.getByRole("dialog", { name: "Children are still on the bus" });
  await expect(still.getByRole("listitem")).toHaveText(["Abena Asante", `Kojo ${marker}`]);
  await still.getByRole("button", { name: "Back" }).click();

  // Opened again with no connection: nothing marked is lost.
  await page.reload();
  await expect(abena.getByText(/^On the bus since/)).toBeVisible();
  await expect(kojo.getByText(/^On the bus since/)).toBeVisible();
  await expect(page.getByText("4 marks are kept on this phone")).toBeVisible();

  // Back online: sent without anyone doing anything, and there on the server.
  await context.setOffline(false);
  await expect(page.getByText(/kept on this phone/)).toHaveCount(0, { timeout: 15_000 });
  await page.reload();
  await expect(abena.getByText(/^On the bus since/)).toBeVisible();
  await page.getByRole("button", { name: "Abena Asante is at school" }).click();
  await page.getByRole("button", { name: `Kojo ${marker} is at school` }).click();
  await expect(kojo.getByText(/^At school \d/)).toBeVisible();
  await page.getByRole("button", { name: "Finish trip" }).click();
  const finish = page.getByRole("dialog", { name: "Finish this trip" });
  await expect(finish.getByRole("button", { name: "Finish trip" })).toBeDisabled();
  await finish.getByRole("checkbox").check();
  await finish.getByRole("button", { name: "Finish trip" }).click();
  await expect(page.getByText(/^Finished at .* bus checked and empty/)).toBeVisible();
});

test("a child found by name is added, and a list kept from another day cannot be marked", async ({
  page,
  context,
}) => {
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/transport/trips`);
  await openMorning(page);
  await page.getByRole("button", { name: "Add a child" }).click();
  const add = page.getByRole("dialog");
  await add.getByLabel("Child's name").fill("kwame men");
  await add
    .getByRole("list", { name: "Students found" })
    .getByRole("button", { name: /Kwame Mensah/ })
    .click();
  await expect(add.getByText("Basic 4A")).toBeVisible();
  await add.getByRole("button", { name: "Yes, on the bus" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "Kwame Mensah" })).toContainText(
    "Not usually on this trip",
  );
  // A child got on after the bus was checked: the trip is open again.
  await expect(page.getByText(/^Finished at/)).toHaveCount(0);
  await expect(page.getByText("Saved for offline use")).toBeVisible({ timeout: 20_000 });

  await page.clock.install({ time: new Date(Date.now() + 26 * 3_600_000) });
  await context.setOffline(true);
  await page.reload();
  await page.clock.runFor(1_000);
  await expect(page.getByText(/, not today\./)).toBeVisible();
  await expect(page.getByRole("button", { name: /Kwame Mensah/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Finish trip" })).toHaveCount(0);
  await context.setOffline(false);
});

test("the office matches the typed name, records when a child got off, and confirms the trip", async ({
  page,
}) => {
  await signIn(page, "admin@example.test", `${SCHOOL.path}/transport/trips`);
  await page.goto(`${SCHOOL.path}/transport/trips`);
  await page
    .getByRole("listitem")
    .filter({ hasText: "1 name to match" })
    .getByRole("link", { name: `${route} · Morning, to school` })
    .click();
  await expect(page.getByText(/Still marked on the bus: Kwame Mensah/)).toBeVisible();
  await expect(page.getByText(/pressed by mistake/)).toBeVisible();

  await page.getByRole("button", { name: `Match Kojo ${marker}` }).click();
  const match = page.getByRole("dialog");
  await match.getByLabel("Student").selectOption({ label: "Yaw Darko" });
  await match.getByRole("button", { name: "Match" }).click();
  await expect(match).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: "Yaw Darko" })).toContainText(
    `typed as “Kojo ${marker}”`,
  );

  await page.getByRole("button", { name: "Kwame Mensah got off" }).click();
  const off = page.getByRole("dialog");
  const now = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Africa/Accra",
  }).format(new Date());
  await off.getByLabel("Time").fill(now);
  await off.getByRole("button", { name: "Save" }).click();
  await expect(off).toBeHidden();
  await page.getByRole("button", { name: "Confirm the bus was empty" }).click();
  await expect(page.getByText(/who confirmed the bus was empty/)).toBeVisible();
});

test.describe("the accountant", () => {
  test.use({ storageState: ACCOUNTANT_AUTH });

  test("sets the fare but does not mark trips", async ({ page }) => {
    await page.goto(`${SCHOOL.path}/transport`);
    await expect(page.getByRole("button", { name: "Add route", exact: true })).toHaveCount(0);
    await page.getByRole("link", { name: route }).click();
    await page.getByRole("navigation", { name: "Route" }).getByRole("link", { name: "Fares" }).click();
    await page.getByLabel(/Fare per term/).fill("450");
    await page.getByRole("button", { name: "Save fares" }).click();
    await expect(page.getByText("Fares saved.")).toBeVisible();
    await page.getByRole("navigation", { name: "Route" }).getByRole("link", { name: "Stops" }).click();
    await expect(page.getByRole("cell", { name: "GH₵450.00" }).first()).toBeVisible();

    await page.goto(`${SCHOOL.path}/transport/trips`);
    await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  });
});

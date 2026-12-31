import { expect, test, type Page } from "@playwright/test";
import QRCode from "qrcode";
import { SCHOOL, signIn, openStudentTab } from "./helpers";

// Runs in order: the office writes two students' codes to NFC cards, and staff on the bus take cards by NFC and by
// camera, without a connection too. No test machine has an NFC chip or a card to photograph, so a stand-in for
// Chrome's reader takes cards from the test, and the camera's video is a drawing of the code; everything after them is
// real. Real phones still have to be tried by hand (docs/11, ID-3).
test.describe.configure({ mode: "serial" });

const marker = Date.now().toString(36);
const route = `Taps ${marker}`;
const RIDER = "Adwoa Boateng";
const OTHER = "Fiifi Annan";
const codes: Record<string, string> = {};

/** Chrome's Web NFC, with `holdCard(text)` for the test; a card written to goes on holding what was written. */
async function withNfc(page: Page) {
  await page.addInitScript(() => {
    const readers = new Set<{ onreading: ((e: unknown) => void) | null }>();
    let waiting: ((card: { text: string; locked: boolean }) => boolean)[] = [];
    class NDEFReader {
      onreading: ((e: unknown) => void) | null = null;
      onreadingerror = null;
      async scan({ signal }: { signal: AbortSignal }) {
        readers.add(this);
        signal.addEventListener("abort", () => readers.delete(this));
      }
      write(message: { records: { data: string }[] }, options: { overwrite: boolean }) {
        return new Promise<void>((resolve, reject) => {
          waiting.push((card) => {
            if (card.text && !options.overwrite) reject(new DOMException("Not empty", "NotAllowedError"));
            else {
              card.text = message.records[0]!.data;
              resolve();
            }
            return true;
          });
        });
      }
      makeReadOnly() {
        return new Promise<void>((resolve) => {
          waiting.push((card) => {
            card.locked = true;
            resolve();
            return true;
          });
        });
      }
    }
    Object.assign(window, {
      NDEFReader,
      holdCard: (card: { text: string; locked: boolean }) => {
        const jobs = waiting;
        waiting = [];
        for (const job of jobs) job(card);
        const data = new DataView(new TextEncoder().encode(card.text).buffer);
        const records = card.text ? [{ recordType: "text", encoding: "utf-8", data }] : [];
        for (const r of readers) r.onreading?.({ message: { records } });
        return card;
      },
    });
  });
}
type Card = { text: string; locked: boolean };
const hold = (page: Page, card: Card) =>
  page.evaluate((c) => (window as unknown as { holdCard: (c: Card) => Card }).holdCard(c), card);

/** The phone's camera, pointed at whatever `point(text)` was last given: a code drawn on a card, or nothing. */
async function withCamera(page: Page) {
  await page.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1280;
    canvas.height = 720;
    const c = canvas.getContext("2d")!;
    let rows: boolean[][] = [];
    setInterval(() => {
      c.fillStyle = "#777";
      c.fillRect(0, 0, 1280, 720);
      const side = 9;
      const from = (axis: number) => axis / 2 - (rows.length * side) / 2;
      if (rows.length) {
        c.fillStyle = "#eee";
        c.fillRect(from(1280) - 40, from(720) - 40, rows.length * side + 80, rows.length * side + 80);
      }
      c.fillStyle = "#222";
      rows.forEach((row, y) =>
        row.forEach((dark, x) => dark && c.fillRect(from(1280) + x * side, from(720) + y * side, side, side)),
      );
    }, 50);
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(20);
    Object.assign(window, { pointCamera: (next: boolean[][]) => (rows = next) });
  });
}
async function point(page: Page, text: string | null) {
  const code = text ? QRCode.create(text, { errorCorrectionLevel: "M" }).modules : null;
  const rows = code
    ? Array.from({ length: code.size }, (_, y) =>
        Array.from({ length: code.size }, (_, x) => Boolean(code.get(y, x))),
      )
    : [];
  await page.evaluate(
    (r) => void (window as unknown as { pointCamera: (r: boolean[][]) => void }).pointCamera(r),
    rows,
  );
}

test("the office sets up a route and writes codes to NFC cards", async ({ page }) => {
  await withNfc(page);
  await signIn(page, "admin@example.test", `${SCHOOL.path}/transport`);
  await page.goto(`${SCHOOL.path}/transport`);
  await page.getByRole("button", { name: "Add route", exact: true }).click();
  const add = page.getByRole("dialog", { name: "Add a route" });
  await add.getByLabel("Name").fill(route);
  await add.getByRole("button", { name: "Save" }).click();
  await expect(add).toBeHidden();
  await page.getByRole("link", { name: route }).click();
  await page.getByRole("button", { name: "Add stop", exact: true }).click();
  const stop = page.getByRole("dialog", { name: "Add a stop" });
  await stop.getByLabel("Stop").fill(`Lorry park ${marker}`);
  await stop.getByRole("button", { name: "Save" }).click();
  await expect(stop).toBeHidden();
  await page.goto(`${SCHOOL.path}/transport/students`);
  await page.getByRole("button", { name: "Add rider", exact: true }).click();
  const assign = page.getByRole("dialog", { name: "Add a rider" });
  await assign.getByLabel("Student").selectOption({ label: RIDER });
  await assign.getByLabel("Stop").selectOption({ label: `Lorry park ${marker}` });
  await assign.getByLabel("Rides").selectOption({ label: "Both ways" });
  await assign.getByRole("button", { name: "Save" }).click();
  await expect(assign).toBeHidden();

  for (const student of [RIDER, OTHER]) {
    await page.goto(`${SCHOOL.path}/students?q=${encodeURIComponent(student)}`);
    await page.getByRole("link", { name: student }).first().click();
    await openStudentTab(page, "Records");
    const write = page.getByRole("button", { name: `Write ${student}'s card` });
    const issue = page.getByRole("button", { name: "Issue a card" });
    await expect(write.or(issue)).toBeVisible();
    if (await issue.isVisible()) await issue.click();
    await write.click();
    const dialog = page.getByRole("dialog", { name: `Write ${student}'s card` });
    await dialog.getByRole("button", { name: "Write a card" }).click();
    await expect(dialog.getByText(/^Hold the blank card flat/)).toBeVisible();

    if (student === RIDER) {
      // A card that is not blank is not written over by accident.
      await hold(page, { text: "someone else's", locked: false });
      await expect(dialog.getByText(/^This card is not blank/)).toBeVisible();
      await dialog.getByRole("button", { name: "Use another card" }).click();
    }
    const card = await hold(page, { text: "", locked: false });
    expect(card.text).toMatch(/^EB1\.[A-Za-z0-9_-]{22}$/);
    codes[student] = card.text;
    await expect(dialog.getByText(/^Written\. Lift the card/)).toBeVisible();
    // Another card does not pass for it.
    await hold(page, { text: "EB1.AAAAAAAAAAAAAAAAAAAAAA", locked: false });
    await expect(dialog.getByText(/Not this student's code/)).toBeVisible();
    await hold(page, card);
    await expect(dialog.getByText(/Card checked and ready/)).toBeVisible();
    if (student === RIDER) {
      await dialog.getByRole("button", { name: "Lock the card" }).click();
      await expect(dialog.getByText(/Locking is permanent/)).toBeVisible();
      await dialog.getByRole("button", { name: "Lock for good" }).click();
      expect((await hold(page, card)).locked).toBe(true);
      await expect(dialog.getByText(/^Card locked/)).toBeVisible();
    }
    await dialog.getByRole("button", { name: "Close" }).first().click();
    await expect(page.getByText(/^NFC card written/)).toContainText(student === RIDER ? "locked" : "written");
  }
});

async function openTrip(page: Page, name: string) {
  await page.goto(`${SCHOOL.path}/transport/trips`);
  await page.getByRole("link", { name: `${route}, ${name}` }).click();
  await expect(page.getByRole("heading", { name: new RegExp(`^${route} · `) })).toBeVisible();
}

test("children tap on and off, in the mode staff chose, with and without a connection", async ({
  page,
  context,
}) => {
  await withNfc(page);
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/transport/trips`);
  await openTrip(page, "morning, to school");
  await expect(page.getByText("Saved for offline use")).toBeVisible({ timeout: 20_000 });
  await context.setOffline(true);
  await page.reload();
  await page.getByRole("button", { name: "Take cards" }).click();
  const taps = page.getByRole("dialog", { name: "Take cards" });
  const result = taps.getByRole("status");
  const rider = { text: codes[RIDER]!, locked: true };

  // Nothing is read before staff say which way children are going.
  await hold(page, rider);
  await expect(result).toContainText("Choose Getting on or Getting off");
  await taps.getByRole("button", { name: "Getting on" }).click();
  await expect(taps.getByText("Ready. Keep this page open.")).toBeVisible();
  await hold(page, rider);
  await expect(result).toContainText("On the bus");
  await expect(result).toContainText(RIDER);
  await expect(taps.getByText("1 on the bus, 0 at school")).toBeVisible();

  // The same card later: already on, and never off.
  await page.waitForTimeout(1_600);
  await hold(page, rider);
  await expect(result).toContainText("Already on at");
  await expect(taps.getByText("1 on the bus, 0 at school")).toBeVisible();

  await hold(page, { text: codes[OTHER]!, locked: false });
  await expect(result).toContainText("No connection to check this card");
  await hold(page, { text: "", locked: false });
  await expect(result).toContainText("Not a student card");

  // Connected: a child from another route is named, and staff decide.
  await context.setOffline(false);
  await page.waitForTimeout(1_600);
  await hold(page, { text: codes[OTHER]!, locked: false });
  await expect(result).toContainText("Not on this route");
  await expect(result).toContainText(OTHER);
  await taps.getByRole("button", { name: "Take them anyway: on the bus" }).click();
  await expect(taps.getByText("2 on the bus, 0 at school")).toBeVisible();
  await hold(page, { text: "EB1.AAAAAAAAAAAAAAAAAAAAAA", locked: false });
  await expect(result).toContainText("Unknown card");

  await taps.getByRole("button", { name: "Getting off" }).click();
  await hold(page, rider);
  await expect(result).toContainText("At school");
  await expect(taps.getByText("1 on the bus, 1 at school")).toBeVisible();

  // By name is one touch away.
  await taps.getByRole("button", { name: "Mark by name" }).click();
  await page.getByRole("button", { name: `${OTHER} is at school` }).click();
  await expect(
    page
      .getByRole("listitem")
      .filter({ hasText: OTHER })
      .getByText(/^At school \d/),
  ).toBeVisible();
  await expect(page.getByText(/kept on this phone/)).toHaveCount(0, { timeout: 15_000 });
});

async function finishTimes(page: Page, morning: string, afternoon: string) {
  await page.goto(`${SCHOOL.path}/transport/settings`);
  await page.getByLabel("Mornings by").fill(morning);
  await page.getByLabel("Afternoons by").fill(afternoon);
  const form = page.locator("form").filter({ has: page.getByLabel("Mornings by") });
  await form.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Saved.").first()).toBeVisible();
}

test("the camera reads the printed code where there is no NFC, and the office sees how each was marked", async ({
  page,
}) => {
  await withCamera(page);
  const response = await page.goto("/login");
  expect(response?.headers()["permissions-policy"]).toContain("camera=(self)");
  await signIn(page, "teacher@example.test", `${SCHOOL.path}/transport/trips`);
  await openTrip(page, "afternoon, home");
  await page.getByRole("button", { name: "Take cards" }).click();
  const taps = page.getByRole("dialog", { name: "Take cards" });
  const result = taps.getByRole("status");
  await taps.getByRole("button", { name: "Getting on" }).click();
  await expect(taps.getByLabel("Camera")).toBeVisible();
  await point(page, codes[RIDER]!);
  await expect(result).toContainText("On the bus");
  await expect(result).toContainText(RIDER);
  // Held in front of the camera: one reading, not one after another.
  await page.waitForTimeout(2_500);
  await expect(result).toContainText("On the bus");
  // Changing the mode with the card still there does not take the child off.
  await taps.getByRole("button", { name: "Getting off" }).click();
  await page.waitForTimeout(1_000);
  await expect(taps.getByText("1 on the bus, 0 off")).toBeVisible();
  await point(page, null);
  await page.waitForTimeout(1_600);
  await point(page, codes[RIDER]!);
  await expect(result).toContainText("Got off");
  await expect(taps.getByText("0 on the bus, 1 off")).toBeVisible();
  await taps.getByRole("button", { name: "Mark by name" }).click();
  await expect(page.getByText(/kept on this phone/)).toHaveCount(0, { timeout: 15_000 });

  await page.context().clearCookies();
  await signIn(page, "admin@example.test", `${SCHOOL.path}/transport/trips`);
  // Today's trips are listed to check from the school's finish-by times: from midnight, so this runs at any hour.
  await finishTimes(page, "00:00", "00:00");
  await page.goto(`${SCHOOL.path}/transport/trips`);
  await page.getByRole("link", { name: `${route} · Morning, to school` }).click();
  await expect(page.getByRole("row").filter({ hasText: RIDER })).toContainText("card tapped");
  const other = page.getByRole("row").filter({ hasText: OTHER });
  await expect(other).toContainText("Not usually on this trip");
  await page.goBack();
  await page.getByRole("link", { name: `${route} · Afternoon, home` }).click();
  await expect(page.getByRole("row").filter({ hasText: RIDER })).toContainText("card scanned");
  await finishTimes(page, "09:00", "18:00");
});

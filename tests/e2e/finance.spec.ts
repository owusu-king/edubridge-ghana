import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTANT_AUTH, SCHOOL, chooseRowAction, signIn } from "./helpers";

/**
 * The school's own money, end to end: the Proprietor's accounts and expenses, and the Accountant's cash taken to the
 * bank and checked against the bank's statement. Names carry the run's mark, so a second run on the same database works.
 */
const RUN = Date.now().toString(36);

async function addAccount(page: Page, school: string, name: string, kind: string) {
  await page.goto(`${school}/finance/accounts`);
  await page.getByRole("button", { name: "Add an account" }).click();
  const dialog = page.getByRole("dialog", { name: "Add an account" });
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Kind").selectOption({ label: kind });
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("row").filter({ hasText: name })).toContainText("Open");
}

test("the Proprietor keeps accounts, and records and voids an expense", async ({ page }) => {
  const school = "/s/adenta-hall";
  const box = `Cash box ${RUN}`;
  await signIn(page, "owner@example.test", `${school}/finance/accounts`);
  await addAccount(page, school, box, "Cash (office or safe)");
  await chooseRowAction(page, box, "Edit");
  const edit = page.getByRole("dialog", { name: `Edit ${box}` });
  await expect(edit.getByLabel("Name")).toHaveValue(box);
  await edit.getByRole("button", { name: "Save" }).click();
  await expect(edit).toBeHidden();
  const account = page.getByRole("row").filter({ hasText: box });
  await chooseRowAction(page, box, "Close");
  await expect(account).toContainText("Closed");
  await chooseRowAction(page, box, "Reopen");
  await expect(account).toContainText("Open");

  // The approval limit is a setting behind a button; the page says it in a line.
  await page.goto(`${school}/finance/expenses`);
  await page.getByRole("button", { name: "Approval limit" }).click();
  const limit = page.getByRole("dialog", { name: "Approval limit" });
  await limit.getByLabel(/Approval needed from/).fill("750");
  await limit.getByRole("button", { name: "Save" }).click();
  await expect(limit).toBeHidden();
  await expect(page.getByText(/750\.00 or more needs the Proprietor's approval/)).toBeVisible();

  const payee = `Asante Stores ${RUN}`;
  await page.getByRole("button", { name: "Record an expense" }).click();
  const record = page.getByRole("dialog", { name: "Record an expense" });
  await record.getByLabel(/^Amount/).fill("120");
  await record.getByLabel("Category").fill("Stationery");
  await record.getByLabel("Paid to").fill(payee);
  await record.getByLabel("Paid from").selectOption({ label: box });
  await record.getByRole("button", { name: "Record expense" }).click();
  await expect(record).toBeHidden();
  const row = page.getByRole("row").filter({ hasText: payee });
  await expect(row).toContainText("Approved");
  await row.getByRole("button", { name: /^More actions for expense/ }).click();
  await page.getByRole("menuitem", { name: "Void" }).click();
  const reason = page.getByRole("dialog", { name: /^Void expense/ });
  await expect(reason.getByText("The record and your reason are kept.")).toBeVisible();
  await reason.getByLabel("Reason").fill("Entered twice");
  await reason.getByRole("button", { name: "Void expense" }).click();
  await expect(row).toContainText("Voided");
  await expect(row).toContainText("Entered twice");
  await expect(row.getByRole("button")).toHaveCount(0);

  // The period applies as it is chosen.
  await page.goto(`${school}/finance`);
  await expect(page.getByRole("heading", { name: "By month" })).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill("2026-10-01");
  await expect(page).toHaveURL(/from=2026-10-01/);
  await expect(page.getByRole("heading", { name: /^1 Oct 2026 to/ })).toBeVisible();
});

test.describe("the Accountant", () => {
  test.use({ storageState: ACCOUNTANT_AUTH });

  test("banks the cash, then matches and explains the bank's statement", async ({ page }) => {
    const bank = `GCB ${RUN}`;
    await addAccount(page, SCHOOL.path, bank, "Bank account");

    await page.goto(`${SCHOOL.path}/finance/deposits`);
    await expect(page.getByRole("heading", { name: "Not yet banked" })).toBeVisible();
    const banked = await page.getByText("All cash and cheques are banked.").count();
    test.skip(banked > 0, "Earlier runs on this database banked every receipt.");
    await page
      .getByRole("checkbox", { name: /^Receipt R/ })
      .first()
      .check();
    await expect(page.getByText("1 receipt chosen")).toBeVisible();
    await page.getByLabel("Bank account").selectOption({ label: bank });
    await page.getByLabel("Bank slip number").fill(`SLIP${RUN}`);
    await page.getByRole("button", { name: "Record deposit" }).click();
    await expect(
      page.getByText("0 receipts chosen").or(page.getByText("All cash and cheques are banked.")),
    ).toBeVisible();
    await page
      .getByRole("navigation", { name: "Cash to bank" })
      .getByRole("link", { name: "Deposits" })
      .click();
    const deposit = page.getByRole("row").filter({ hasText: bank });
    await expect(deposit).toContainText("Not yet on a statement");
    // Only the Proprietor cancels a deposit.
    await expect(deposit.getByRole("button")).toHaveCount(0);
    const amount = (await deposit.getByRole("cell").nth(3).innerText()).replace(/[^\d.]/g, "");

    // The statement has the deposit without its slip number, and a charge EduBridge does not know.
    const today = await page.evaluate(() => new Date().toISOString().slice(0, 10));
    await page.goto(`${SCHOOL.path}/finance/bank`);
    await page.getByRole("combobox", { name: "Account" }).selectOption({ label: bank });
    await expect(page).toHaveURL(/account=/);
    await page.getByRole("button", { name: "Import statement" }).click();
    const upload = page.getByRole("dialog", { name: `Import a statement for ${bank}` });
    await upload.getByLabel("Bank statement (CSV)").setInputFiles({
      name: "statement.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(
        `Date,Description,Reference,Debit,Credit\n${today},Cash paid in,,,${amount}\n${today},SMS alert charge,,1.50,\n`,
      ),
    });
    await upload.getByRole("button", { name: "Import" }).click();
    // What was read stays on screen until the person closes it.
    await expect(upload.getByRole("status")).toContainText("2 lines added");
    await page.keyboard.press("Escape");
    await expect(upload).toBeHidden();

    const charge = page.getByRole("row").filter({ hasText: "SMS alert charge" });
    await charge.getByRole("button", { name: /^Explain the line of/ }).click();
    const explain = page.getByRole("dialog", { name: "Explain this line" });
    await explain.getByLabel("What it is").fill("Bank charge");
    await explain.getByRole("button", { name: "Save" }).click();
    await expect(charge).toContainText("Explained: Bank charge");

    const paidIn = page.getByRole("row").filter({ hasText: "Cash paid in" });
    // Matched by itself on amount and day, or offered: either way it can be unmatched and matched again by hand.
    if (await paidIn.getByText("automatic").count()) {
      await paidIn.getByRole("button", { name: /^More actions for the line of/ }).click();
      await page.getByRole("menuitem", { name: "Unmatch" }).click();
    }
    await expect(paidIn).toContainText("Could be:");
    await paidIn.getByRole("button", { name: /^Match the line of/ }).click();
    await expect(paidIn).toContainText(/Deposit D/i);
    await expect(paidIn).not.toContainText("Could be:");
    await expect(page.getByText("Every line is matched.")).toBeVisible();
  });
});

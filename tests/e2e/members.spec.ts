import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { chooseRowAction, SCHOOL, signIn } from "./helpers";

test("an admin invites, scopes, edits and suspends a member", async ({ page, browser }) => {
  const id = randomUUID().slice(0, 8);
  const email = `staff-${id}@example.test`;
  const name = `Kwame Synthetic ${id}`;
  await signIn(page, "admin@example.test");
  await page.goto(`${SCHOOL.path}/members`);

  // Invite a teacher limited to one campus.
  await page.getByRole("button", { name: "Invite member" }).click();
  const invite = page.getByRole("dialog", { name: "Invite a member" });
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("checkbox", { name: "Teacher", exact: true }).check();
  await invite.getByLabel("Only selected campuses").check();
  await invite.getByLabel("Sakumono").check();
  await invite.getByRole("button", { name: "Create invitation" }).click();
  const link = await invite.getByLabel("Invitation link").inputValue();
  await invite.getByRole("button", { name: "Done" }).click();
  const tabs = page.getByRole("navigation", { name: "Members", exact: true });
  await tabs.getByRole("link", { name: "Invitations" }).click();
  await expect(page.getByRole("row", { name: new RegExp(email) })).toBeVisible();

  // The invitee accepts in their own browser.
  const context = await browser.newContext();
  const member = await context.newPage();
  await member.goto(new URL(link).pathname);
  await member.getByLabel("Full name").fill(name);
  await member.getByLabel("Password").fill("a-long-synthetic-password");
  await member.getByRole("button", { name: "Join" }).click();
  await expect(member).toHaveURL(SCHOOL.path);

  // The admin sees the new member with their campus and changes their access.
  await page.goto(`${SCHOOL.path}/members`);
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row.getByText("Sakumono")).toBeVisible();
  await chooseRowAction(page, name, "Edit access");
  const edit = page.getByRole("dialog", { name: `Edit access for ${name}` });
  await edit.getByRole("checkbox", { name: "Teacher", exact: true }).uncheck();
  await edit.getByRole("button", { name: "Save access" }).click();
  await expect(edit.getByText("Choose at least one role.")).toBeVisible();
  await edit.getByLabel("Administrator").check();
  await edit.getByLabel("All campuses").check();
  await edit.getByRole("button", { name: "Save access" }).click();
  await expect(edit).toBeHidden();
  await expect(row.getByText("Administrator").filter({ visible: true })).toBeVisible();
  await expect(row.getByText("All campuses")).toBeVisible();

  // Suspension locks them out on their next request.
  await chooseRowAction(page, name, "Suspend");
  await page.getByRole("dialog").getByRole("button", { name: "Suspend member" }).click();
  await expect(row.getByText("Suspended").filter({ visible: true })).toBeVisible();
  await member.reload();
  await expect(member.getByRole("heading", { name: "Page not found" })).toBeVisible();

  await chooseRowAction(page, name, "Reactivate");
  await page.getByRole("dialog").getByRole("button", { name: "Reactivate member" }).click();
  await expect(row.getByText("Active").filter({ visible: true })).toBeVisible();
  await member.reload();
  await expect(member.getByRole("complementary", { name: "Sidebar" }).getByText(SCHOOL.name)).toBeVisible();
  await context.close();

  // Every change is in the audit log.
  await page.goto(`${SCHOOL.path}/audit`);
  await expect(page.getByRole("cell", { name: "Member reactivated" }).first()).toBeVisible();
  await expect(page.getByRole("cell", { name: "Member access changed" }).first()).toBeVisible();
});

test("admins cannot change owners or invite owners; invitations can be revoked", async ({ page }) => {
  await signIn(page, "admin@example.test");
  await page.goto(`${SCHOOL.path}/members`);
  const ownerRow = page.getByRole("row", { name: /Efua Mensah-Larbi/ });
  await expect(ownerRow.getByRole("button")).toHaveCount(0);
  const selfRow = page.getByRole("row", { name: /Kwabena Ofori/ });
  // Their own row, and a parent's, offer only what may be done.
  const items = page.getByRole("menu").getByRole("menuitem");
  await selfRow.getByRole("button", { name: /^More actions/ }).click();
  await expect(items).toHaveText(["Edit access"]);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  const parentRow = page.getByRole("row", { name: /Abena Owusu/ });
  await parentRow.getByRole("button", { name: /^More actions/ }).click();
  await expect(items).toHaveText(["Suspend"]);
  await page.keyboard.press("Escape");

  const email = `revoke-${randomUUID().slice(0, 8)}@example.test`;
  await page.getByRole("button", { name: "Invite member" }).click();
  const invite = page.getByRole("dialog", { name: "Invite a member" });
  await expect(invite.getByRole("checkbox", { name: "Proprietor" })).toHaveCount(0);
  await expect(invite.getByRole("checkbox", { name: "Head teacher" })).toBeVisible();
  await invite.getByLabel("Email").fill(email);
  await invite.getByRole("button", { name: "Create invitation" }).click();
  await invite.getByRole("button", { name: "Done" }).click();

  await page
    .getByRole("navigation", { name: "Members", exact: true })
    .getByRole("link", { name: "Invitations" })
    .click();
  await chooseRowAction(page, email, "Revoke");
  await page.getByRole("dialog").getByRole("button", { name: "Revoke invitation" }).click();
  await expect(page.getByRole("row", { name: new RegExp(email) })).toHaveCount(0);
});

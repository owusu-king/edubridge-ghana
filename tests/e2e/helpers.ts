import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { expect, type Locator, type Page } from "@playwright/test";
import { base32Decode, timeStep, totpAt } from "../../src/server/auth/totp";

/** Matches scripts/seed.ts (synthetic accounts). */
export const PASSWORD = "edubridge-dev-only";
export const PLATFORM_TOTP_SECRET = "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP";
export const ACCOUNTANT_TOTP_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
export const PLATFORM_AUTH = "playwright/.auth/platform.json";
/** The seeded accountant, signed in once by the setup project (parallel two-step sign-ins would collide). */
export const ACCOUNTANT_AUTH = "playwright/.auth/accountant.json";
export const SCHOOL = { path: "/s/kpone-ridge", name: "Kpone Ridge International School" };

/** Signs in with the seeded password, and a two-step code when the account has a TOTP secret. */
export async function signIn(page: Page, email: string, next?: string, totpSecret?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  if (totpSecret) await completeTwoStep(page, totpSecret);
  else await expect(page).not.toHaveURL(/\/login/);
}

/**
 * The server accepts each 30-second step once per user (replay protection) and allows one step of drift.
 * To never submit a used code — which would also count towards the sign-in throttle — the steps used are
 * remembered across test runs, and the next unused step is chosen (waiting for it if necessary).
 */
const STEP_FILE = "playwright/.auth/totp-steps.json";

function readSteps(): Record<string, number> {
  try {
    return JSON.parse(readFileSync(STEP_FILE, "utf8")) as Record<string, number>;
  } catch {
    return {};
  }
}

export async function totp(secret: string): Promise<string> {
  const steps = readSteps();
  let step = Math.max(timeStep(), (steps[secret] ?? 0) + 1);
  while (step > timeStep() + 1) await new Promise((r) => setTimeout(r, 1000));
  step = Math.max(step, timeStep());
  mkdirSync(dirname(STEP_FILE), { recursive: true });
  writeFileSync(STEP_FILE, JSON.stringify({ ...readSteps(), [secret]: step }));
  return totpAt(base32Decode(secret), step);
}

export async function completeTwoStep(page: Page, secret: string) {
  await expect(page).toHaveURL(/\/login\/verify/);
  await page.getByLabel("Verification code").fill(await totp(secret));
  await page.getByRole("button", { name: "Verify" }).click();
  await expect(page).not.toHaveURL(/\/login/);
}

/** Sets up two-step verification on /account/security; returns the secret for later codes. */
export async function enrollTwoStep(page: Page): Promise<{ secret: string; recoveryCodes: string[] }> {
  await page.getByRole("button", { name: "Set up two-step verification" }).click();
  const secret = (await page.getByTestId("mfa-secret").innerText()).replace(/\s+/g, "");
  await page.getByLabel("Code from your app").fill(await totp(secret));
  await page.getByRole("button", { name: "Turn on" }).click();
  const items = page.getByRole("list", { name: "Recovery codes" }).getByRole("listitem");
  await expect(items).toHaveCount(10);
  const recoveryCodes = await items.allInnerTexts();
  await page.getByRole("button", { name: "I have saved them" }).click();
  return { secret, recoveryCodes };
}

interface MailboxEntry {
  channel: "email" | "sms";
  to: string;
  subject?: string;
  text: string;
}

/** Messages to a recipient in the local mailbox file, oldest first (it keeps earlier runs' messages too). */
export function readMailbox(to: string, match?: RegExp): MailboxEntry[] {
  let lines: string[] = [];
  try {
    lines = readFileSync(".dev-mailbox.jsonl", "utf8").trim().split("\n");
  } catch {
    return [];
  }
  return lines
    .filter(Boolean)
    .map((l) => JSON.parse(l) as MailboxEntry)
    .filter((m) => m.to === to && (!match || match.test(m.text)));
}

/** How many development-mailbox messages a recipient has (to wait for a newer one later). */
export function mailboxCount(to: string, match?: RegExp): number {
  return readMailbox(to, match).length;
}

/**
 * Waits for the newest development-mailbox message to a recipient (written by the log provider). With
 * `after`, only a message beyond that many earlier ones counts, so an older message is never mistaken
 * for the one just sent.
 */
export async function waitForMessage(to: string, match?: RegExp, after = 0): Promise<MailboxEntry> {
  let found: MailboxEntry | undefined;
  await expect
    .poll(
      () => {
        const messages = readMailbox(to, match);
        found = messages.length > after ? messages.at(-1) : undefined;
        return Boolean(found);
      },
      { timeout: 10_000 },
    )
    .toBe(true);
  return found!;
}

/** The path of the first app link in a message, e.g. "/invite/abc". */
export function linkPath(text: string): string {
  const url = text.match(/https?:\/\/\S+/)?.[0];
  if (!url) throw new Error("No link in message");
  return new URL(url).pathname;
}

/**
 * The school's sidebar with every folded section opened (2026-12-01: sections start open or closed by role), so a
 * test sees every link the person has, and a link that is not there is really not there.
 */
export async function openSidebar(page: Page): Promise<Locator> {
  const nav = page.getByRole("navigation", { name: "School" });
  await nav.waitFor();
  const folded = nav.locator('button[aria-expanded="false"]');
  while ((await folded.count()) > 0) await folded.first().click();
  return nav;
}

/** Opens a Fees page from its tab's menu (2026-12-01: a tab's pages show when the pointer rests on it). */
export async function openFeesView(page: Page, tab: string, view: string): Promise<void> {
  const nav = page.getByRole("navigation", { name: "Fees" });
  // Hover again if the first one landed while the page was still settling.
  await expect(async () => {
    await page.mouse.move(0, 0);
    await nav.getByRole("link", { name: new RegExp(`^${tab}`) }).hover();
    await expect(page.getByRole("menuitem", { name: view, exact: true })).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await page.getByRole("menuitem", { name: view, exact: true }).click();
}

/** Chooses an item from a row's "⋯" menu (2026-12-01: a row shows its main action, the rest are in this menu). */
export async function chooseRowAction(page: Page, of: string, item: string): Promise<void> {
  await page.getByRole("button", { name: `More actions for ${of}` }).click();
  await page.getByRole("menuitem", { name: item, exact: true }).click();
}

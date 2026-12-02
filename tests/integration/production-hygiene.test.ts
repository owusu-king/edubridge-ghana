import { eq } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { createSession, purgeExpiredSessions, SESSION_LIFETIME_MS } from "@/server/auth/sessions";
import { purgeOldLoginAttempts } from "@/server/auth/sign-in";
import { loginAttempts, sessions } from "@/server/db/schema";
import { databaseRoleProblem } from "@/server/health/service";
import { connect, createUser } from "../support/fixtures";

const conn = connect();
afterAll(() => conn.close());
const DAY = 24 * 60 * 60 * 1000;

/**
 * The worker's hourly clean-up of staff sign-ins (production readiness audit, 2026-11-19). Rows are dated in
 * 2001 and the purge runs "as of" 2001, so parallel test files' rows (dated now) are never touched.
 */
describe("worker clean-up of staff sign-ins", () => {
  const base = new Date("2001-03-01T00:00:00Z");

  it("removes expired staff sessions and keeps live ones", async () => {
    const user = await createUser(conn.owner);
    const expired = await createSession(
      conn.app,
      user.id,
      {},
      new Date(base.getTime() - SESSION_LIFETIME_MS - DAY),
    );
    const live = await createSession(conn.app, user.id, {}, base);
    const removed = await purgeExpiredSessions(conn.app, base);
    expect(removed).toBeGreaterThanOrEqual(1);
    const left = await conn.owner
      .select({ id: sessions.id })
      .from(sessions)
      .where(eq(sessions.userId, user.id));
    expect(left).toHaveLength(1);
    expect(expired.token).not.toBe(live.token);
  });

  it("removes failed sign-in records older than a day and keeps recent ones for throttling", async () => {
    const email = `purge-${crypto.randomUUID()}@example.test`;
    await conn.app.insert(loginAttempts).values([
      { email, ipAddress: null, attemptedAt: new Date(base.getTime() - 2 * DAY) },
      { email, ipAddress: null, attemptedAt: new Date(base.getTime() - 60_000) },
    ]);
    expect(await purgeOldLoginAttempts(conn.app, base)).toBeGreaterThanOrEqual(1);
    const left = await conn.owner.select().from(loginAttempts).where(eq(loginAttempts.email, email));
    expect(left.map((r) => r.attemptedAt.getTime())).toEqual([base.getTime() - 60_000]);
  });
});

describe("start-up database role check", () => {
  it("accepts the restricted application role", async () => {
    expect(await databaseRoleProblem(conn.app)).toBeNull();
  });
});

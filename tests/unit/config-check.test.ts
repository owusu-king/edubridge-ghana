import { describe, expect, it } from "vitest";
import { assertProductionConfig, productionConfigProblems, unsafeDatabaseRole } from "@/server/config-check";
import { DEV_MOCK_SECRET } from "@/server/mobile-money/mock";

const KEY = Buffer.alloc(32, 7).toString("base64");
const good = {
  NODE_ENV: "production",
  DATABASE_URL: "postgres://edubridge_app:secret@db.internal:5432/edubridge",
  APP_URL: "https://app.example.com",
  MFA_ENCRYPTION_KEY: KEY,
};

describe("productionConfigProblems", () => {
  it("accepts a complete production configuration", () => {
    expect(productionConfigProblems(good)).toEqual([]);
  });

  it("checks nothing outside production", () => {
    expect(productionConfigProblems({ NODE_ENV: "development" })).toEqual([]);
    expect(productionConfigProblems({})).toEqual([]);
  });

  it("requires the database, the public address over HTTPS and a valid encryption key", () => {
    expect(productionConfigProblems({ NODE_ENV: "production" })).toHaveLength(3);
    expect(productionConfigProblems({ ...good, APP_URL: "http://app.example.com" })).toEqual([
      expect.stringContaining("https://"),
    ]);
    expect(productionConfigProblems({ ...good, APP_URL: "not a url" })).toEqual([
      expect.stringContaining("not a valid address"),
    ]);
    expect(productionConfigProblems({ ...good, MFA_ENCRYPTION_KEY: "c2hvcnQ=" })).toEqual([
      expect.stringContaining("32 random bytes"),
    ]);
  });

  it.each([
    ["NOTIFICATIONS_TRANSPORT", "log"],
    ["MOBILE_MONEY_PROVIDER", "mock"],
    ["EDUBRIDGE_PAYMENTS_PROVIDER", "mock"],
    ["PLATFORM_MFA_REQUIRED", "false"],
    ["PASSWORD_RESET_LIMIT_PER_IP_HOUR", "100000"],
  ])("refuses the test-only switch %s=%s on a public address", (name, value) => {
    expect(productionConfigProblems({ ...good, [name]: value })).toEqual([expect.stringContaining(name)]);
  });

  it("allows the real values of those settings", () => {
    expect(
      productionConfigProblems({
        ...good,
        MOBILE_MONEY_PROVIDER: "paystack",
        PLATFORM_MFA_REQUIRED: "true",
        NOTIFICATIONS_TRANSPORT: "",
      }),
    ).toEqual([]);
  });

  it("allows the test-only switches for a production build served on localhost (end-to-end runs)", () => {
    const e2e = {
      ...good,
      APP_URL: "http://localhost:3200",
      NOTIFICATIONS_TRANSPORT: "log",
      MOBILE_MONEY_PROVIDER: "mock",
      EDUBRIDGE_PAYMENTS_PROVIDER: "mock",
      PASSWORD_RESET_LIMIT_PER_IP_HOUR: "100000",
    };
    expect(productionConfigProblems(e2e)).toEqual([]);
  });

  it("refuses the development mock secret, or a short one, on a public address", () => {
    expect(productionConfigProblems({ ...good, MOBILE_MONEY_MOCK_SECRET: DEV_MOCK_SECRET })).toHaveLength(1);
    expect(productionConfigProblems({ ...good, MOBILE_MONEY_MOCK_SECRET: "short" })).toHaveLength(1);
    expect(productionConfigProblems({ ...good, MOBILE_MONEY_MOCK_SECRET: "x".repeat(40) })).toEqual([]);
  });

  it("lists every problem in one error", () => {
    expect(() => assertProductionConfig({ NODE_ENV: "production" }, "worker")).toThrow(
      /worker refused to start[\s\S]*DATABASE_URL[\s\S]*APP_URL[\s\S]*MFA_ENCRYPTION_KEY/,
    );
    expect(() => assertProductionConfig(good, "worker")).not.toThrow();
  });
});

describe("unsafeDatabaseRole", () => {
  it("refuses roles that bypass row-level security", () => {
    expect(unsafeDatabaseRole({ name: "edubridge_app", superuser: false, bypassRls: false })).toBeNull();
    expect(unsafeDatabaseRole({ name: "edubridge_backup", superuser: false, bypassRls: true })).toMatch(
      /bypasses row-level security/,
    );
    expect(unsafeDatabaseRole({ name: "postgres", superuser: true, bypassRls: true })).toMatch(/superuser/);
  });
});

import { DEV_MOCK_SECRET } from "./mobile-money/mock";

/**
 * Checks a production deployment's configuration before the web server or the worker starts, so a missing
 * secret or a switch meant only for tests stops the release instead of failing quietly later.
 *
 * Several switches exist for end-to-end runs of a production build on one machine (Playwright, CI): they
 * write messages to a file, approve payments with no money moving, or turn off two-step verification for
 * platform staff. They are honoured only while APP_URL is a local address; on a public address they are
 * refused, because each one would expose families' data or record payments that never happened.
 *
 * Pure (no I/O) so the rules are unit-tested; see also `unsafeDatabaseRole` for the runtime role check.
 */
type Env = Readonly<Record<string, string | undefined>>;

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Test-only switches and the value that makes each one dangerous. */
const TEST_ONLY: { name: string; unsafe: (value: string) => boolean; why: string }[] = [
  {
    name: "NOTIFICATIONS_TRANSPORT",
    unsafe: (v) => v === "log",
    why: "writes every message, sign-in codes included, to a file instead of sending it",
  },
  {
    name: "MOBILE_MONEY_PROVIDER",
    unsafe: (v) => v === "mock",
    why: "lets every school take test-mode Mobile Money payments that record fees paid with no money moving",
  },
  {
    name: "EDUBRIDGE_PAYMENTS_PROVIDER",
    unsafe: (v) => v === "mock",
    why: "marks EduBridge invoices paid with no money moving",
  },
  {
    name: "PLATFORM_MFA_REQUIRED",
    unsafe: (v) => v === "false",
    why: "lets platform staff, who can reach every school, sign in without two-step verification",
  },
  {
    name: "PASSWORD_RESET_LIMIT_PER_IP_HOUR",
    unsafe: (v) => v !== "",
    why: "changes the limit that stops password resets being used to flood inboxes",
  },
];

function isLocalOrigin(url: URL): boolean {
  return LOCAL_HOSTS.has(url.hostname);
}

/** Problems that must stop a production start; empty outside production or when all is well. */
export function productionConfigProblems(env: Env): string[] {
  if (env.NODE_ENV !== "production") return [];
  const problems: string[] = [];
  const value = (name: string) => env[name]?.trim() ?? "";

  if (!value("DATABASE_URL")) problems.push("DATABASE_URL is not set.");

  let appUrl: URL | null = null;
  try {
    appUrl = value("APP_URL") ? new URL(value("APP_URL")) : null;
  } catch {
    problems.push("APP_URL is not a valid address.");
  }
  if (!value("APP_URL"))
    problems.push("APP_URL is not set (the public origin, e.g. https://app.example.com).");
  const local = appUrl ? isLocalOrigin(appUrl) : false;
  if (appUrl && !local && appUrl.protocol !== "https:")
    problems.push("APP_URL must use https:// (sign-in cookies are only sent over HTTPS in production).");

  const key = value("MFA_ENCRYPTION_KEY");
  if (!key) problems.push("MFA_ENCRYPTION_KEY is not set.");
  else if (Buffer.from(key, "base64").length !== 32)
    problems.push("MFA_ENCRYPTION_KEY must be 32 random bytes, base64 encoded.");

  if (appUrl && !local) {
    for (const s of TEST_ONLY)
      if (env[s.name] !== undefined && s.unsafe(value(s.name)))
        problems.push(`${s.name}=${value(s.name)} is for local test runs only: it ${s.why}. Remove it.`);
    const mockSecret = value("MOBILE_MONEY_MOCK_SECRET");
    if (mockSecret && (mockSecret === DEV_MOCK_SECRET || mockSecret.length < 32))
      problems.push(
        "MOBILE_MONEY_MOCK_SECRET must be a long random value of your own (32 characters or more), not the development one.",
      );
  }
  return problems;
}

/** Throws one error listing every problem, for the web server's and the worker's start-up. */
export function assertProductionConfig(env: Env, component: string): void {
  const problems = productionConfigProblems(env);
  if (problems.length)
    throw new Error(
      `EduBridge ${component} refused to start: the production configuration is unsafe.\n- ${problems.join("\n- ")}`,
    );
}

/**
 * Logs why the web server will not start and exits, so the platform marks the release as failed. (An error
 * thrown from the instrumentation hook leaves Next.js running and answering every request with 500.)
 */
export function stopStart(error: unknown): never {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

/**
 * Row-level security keeps schools apart only for a role that cannot bypass it. Returns a problem when the
 * running role is a superuser or has BYPASSRLS (e.g. DATABASE_URL pointed at the owner or backup role).
 */
export function unsafeDatabaseRole(role: {
  name: string;
  superuser: boolean;
  bypassRls: boolean;
}): string | null {
  if (!role.superuser && !role.bypassRls) return null;
  return `DATABASE_URL connects as "${role.name}", which ${role.superuser ? "is a superuser" : "bypasses row-level security"}; the app must use the restricted application role (edubridge_app).`;
}

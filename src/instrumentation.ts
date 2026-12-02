/**
 * Runs once when the web server starts. In production it refuses to start with an unsafe configuration
 * (see src/server/config-check.ts) or with a database role that bypasses row-level security. An unreachable
 * database does not stop the start: /api/health reports it, and the platform restarts or holds traffic.
 */
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NODE_ENV !== "production") return;
  const { assertProductionConfig, stopStart } = await import("./server/config-check");
  try {
    assertProductionConfig(process.env, "web server");
  } catch (error) {
    stopStart(error);
  }

  const { db } = await import("./server/db/client");
  const { databaseRoleProblem } = await import("./server/health/service");
  let problem: string | null = null;
  try {
    problem = await databaseRoleProblem(db());
  } catch (error) {
    console.error(
      "start-up check: database not reachable, role not checked",
      error instanceof Error ? error.message : error,
    );
  }
  if (problem) stopStart(`EduBridge web server refused to start: ${problem}`);
}

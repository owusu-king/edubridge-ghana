import "server-only";
import { sql } from "drizzle-orm";
import { unsafeDatabaseRole } from "../config-check";
import type { Database } from "../db/client";

/** True when the database answers a trivial query. */
export async function databaseIsHealthy(database: Database): Promise<boolean> {
  try {
    await database.execute(sql`select 1`);
    return true;
  } catch {
    return false;
  }
}

/**
 * A problem when the running role could read every school (superuser or BYPASSRLS), else null. Throws when
 * the database cannot be reached, so the caller decides whether that should stop a start.
 */
export async function databaseRoleProblem(database: Database): Promise<string | null> {
  const result = await database.execute<{ name: string; superuser: boolean; bypass_rls: boolean }>(
    sql`select rolname as name, rolsuper as superuser, rolbypassrls as bypass_rls from pg_roles where rolname = current_user`,
  );
  const row = result.rows[0];
  if (!row) return null;
  return unsafeDatabaseRole({ name: row.name, superuser: row.superuser, bypassRls: row.bypass_rls });
}

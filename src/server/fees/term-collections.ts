import "server-only";
import { sql } from "drizzle-orm";
import { addDays } from "../../lib/attendance";
import type { Transaction } from "../db/client";
import type { TenantContext } from "../tenancy/service";

/**
 * Which payments count towards a term (founder's decision, 2026-12-28): those dated within it, and those made between
 * terms, which count towards the next one, because families who pay in the holidays are usually paying ahead. So a
 * payment is in at most one term, and every figure of what a term collected (Command Center, Insights, board summary,
 * forecast) uses this rule. Reports for chosen dates (Payments, Fee reports) are by date and do not change.
 */

/**
 * How long before a term payments may count towards it: longer than any school holiday. It is the limit for a
 * school's first term, and where a term in between was never set up.
 */
export const EARLY_PAYMENT_DAYS = 90;

/** The first day whose payments count towards the term starting on `startsOn`: the day after the term before ended. */
export async function collectsFrom(tx: Transaction, ctx: TenantContext, startsOn: string): Promise<string> {
  const { rows } = await tx.execute<{ ended: string | null }>(sql`
    select max(ends_on)::text as ended from terms
    where tenant_id = ${ctx.tenant.id} and ends_on < ${startsOn}`);
  const earliest = addDays(startsOn, -EARLY_PAYMENT_DAYS);
  const ended = rows[0]?.ended;
  const next = ended ? addDays(ended, 1) : earliest;
  return next > earliest ? next : earliest;
}

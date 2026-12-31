"use server";

import type { Route } from "next";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { findReceipts } from "@/server/fees/payments";
import { listStaff } from "@/server/staff/records";
import { findGuardians } from "@/server/students/guardians";
import { listStudents } from "@/server/students/service";
import { formatCalendarDate } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

/** A record quick find can open. A guardian opens their child's page, where their details are. */
export interface QuickRecord {
  kind: "student" | "guardian" | "staff" | "receipt";
  label: string;
  detail: string;
  /** Shown at the right end: a class, an amount. */
  end?: string;
  href: Route;
  /** A student's photo (an address that checks access again). */
  photo?: string;
}

const MAX_STUDENTS = 6;
const MAX_STAFF = 4;

/**
 * Students (name, admission number or a guardian's phone), guardians and staff (by name) and receipts (by number)
 * matching what was typed in quick find (Ctrl+K). Each search goes through the same services and permission checks as
 * the pages themselves: a teacher finds only students in the classes they teach, campus-limited staff only their
 * campuses.
 */
export async function quickFindAction(slug: string, query: unknown): Promise<QuickRecord[]> {
  const q = typeof query === "string" ? query.trim().slice(0, 60) : "";
  if (q.length < 2) return [];
  const { ctx } = await requireTenant(slug);
  const records: QuickRecord[] = [];
  if (allowed(ctx, "students.view")) {
    const { rows } = await listStudents(db(), ctx, { q });
    for (const s of rows.slice(0, MAX_STUDENTS))
      records.push({
        kind: "student",
        label: s.fullName,
        detail: s.admissionNumber,
        end: s.className ?? undefined,
        href: schoolPath(ctx.tenant.slug, `students/${s.id}`),
        photo: s.photo ? schoolPath(ctx.tenant.slug, `students/${s.id}/photo`) : undefined,
      });
    for (const g of await findGuardians(db(), ctx, q))
      records.push({
        kind: "guardian",
        label: g.name,
        detail: `Guardian of ${g.students.map((s) => s.name).join(", ")}`,
        href: schoolPath(ctx.tenant.slug, `students/${g.students[0]!.id}`),
      });
  }
  if (allowed(ctx, "staff.view"))
    for (const s of (await listStaff(db(), ctx, { q })).slice(0, MAX_STAFF))
      records.push({
        kind: "staff",
        label: s.name,
        detail: "Staff",
        end: s.position ?? undefined,
        href: schoolPath(ctx.tenant.slug, `staff/${s.id}`),
      });
  if (allowed(ctx, "fees.view")) {
    const money = moneyFormatter(ctx.tenant.currencyCode);
    for (const r of await findReceipts(db(), ctx, q))
      records.push({
        kind: "receipt",
        label: `Receipt ${r.receiptNumber}`,
        detail: [r.studentName, formatCalendarDate(r.paidOn), r.voided ? "Voided" : null]
          .filter(Boolean)
          .join(" · "),
        end: money(r.amountPesewas),
        href: schoolPath(ctx.tenant.slug, `fees/receipts/${r.id}`),
      });
  }
  return records;
}

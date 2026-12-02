"use server";

import type { Route } from "next";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { findReceipts } from "@/server/fees/payments";
import { listStudents } from "@/server/students/service";
import { formatCalendarDate } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

/** A record quick find can open: a student or a receipt. */
export interface QuickRecord {
  kind: "student" | "receipt";
  label: string;
  detail: string;
  href: Route;
}

const MAX_STUDENTS = 6;

/**
 * Students (name, admission number or a guardian's phone) and receipts (by number) matching what was typed in quick
 * find (Ctrl+K). Each search goes through the same services and permission checks as the Students and Payments
 * pages: a teacher finds only students in the classes they teach, campus-limited staff only their campuses.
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
        detail: [s.admissionNumber, s.className].filter(Boolean).join(" · "),
        href: schoolPath(ctx.tenant.slug, `students/${s.id}`),
      });
  }
  if (allowed(ctx, "fees.view")) {
    const money = moneyFormatter(ctx.tenant.currencyCode);
    for (const r of await findReceipts(db(), ctx, q))
      records.push({
        kind: "receipt",
        label: `Receipt ${r.receiptNumber}`,
        detail: [
          r.studentName,
          money(r.amountPesewas),
          formatCalendarDate(r.paidOn),
          r.voided ? "Voided" : null,
        ]
          .filter(Boolean)
          .join(" · "),
        href: schoolPath(ctx.tenant.slug, `fees/receipts/${r.id}`),
      });
  }
  return records;
}

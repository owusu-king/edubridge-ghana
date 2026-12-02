import "server-only";
import type { StudentStatus } from "@/lib/students";
import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { isIsoDate } from "@/lib/attendance";
import { daysBetween } from "@/lib/dashboard";
import { todayIn } from "@/lib/format";
import { parseMoney, sumPesewas } from "@/lib/money";
import { recordAudit } from "../audit/record";
import { queuePaymentReceipt } from "../messages/receipts";
import { assertAllowed } from "../authz/permissions";
import type { Database, Transaction } from "../db/client";
import { withTenant } from "../db/context";
import {
  classes,
  enrolments,
  ledgerEntries,
  PAYMENT_METHODS,
  payments,
  paymentVoids,
  students,
  tenantCounters,
  terms,
  users,
} from "../db/schema";
import { DomainError, PG_UNIQUE_VIOLATION, pgErrorCode } from "../errors";
import type { TenantContext } from "../tenancy/service";
import { campusScopeFilter, loadFinanceStudent } from "./access";

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: "Cash",
  mobile_money: "Mobile Money",
  bank_deposit: "Bank deposit",
  bank_transfer: "Bank transfer",
  cheque: "Cheque",
};

const scope = (ctx: TenantContext) => ({
  tenantId: ctx.tenant.id,
  userId: ctx.userId,
  supportGrantId: ctx.support?.grantId,
});
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a date.");
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

const recordSchema = (currency: string) =>
  z
    .object({
      studentId: z.string().uuid(),
      amount: z.string().transform((text, ctx) => {
        const pesewas = parseMoney(text, currency);
        if (pesewas === null || pesewas === 0) {
          ctx.addIssue({ code: "custom", message: "Enter the amount received, like 450 or 450.50." });
          return z.NEVER;
        }
        return pesewas;
      }),
      method: z.enum(PAYMENT_METHODS, { message: "Choose how the money was paid." }),
      reference: z.preprocess(
        blankToUndefined,
        z.string().trim().max(60, "Use 60 characters or fewer.").optional(),
      ),
      payerName: z.preprocess(
        blankToUndefined,
        z.string().trim().max(120, "Use 120 characters or fewer.").optional(),
      ),
      paidOn: isoDate,
      idempotencyKey: z.string().uuid(),
      /** Set after the person has seen that the reference was used before and confirmed it is another payment. */
      confirmDuplicate: z.boolean().optional(),
      /** The provisional receipt given while offline (sync protocol only). */
      provisionalReference: z
        .string()
        .regex(/^P-[0-9A-F]{8}-\d{4,6}$/, "Not a provisional receipt number.")
        .optional(),
    })
    .refine((v) => v.method === "cash" || v.reference, {
      message: "Enter the transaction, slip or cheque number.",
      path: ["reference"],
    });

export interface RecordedPayment {
  paymentId: string;
  receiptNumber: string;
  /** True when this submission had already been recorded (double submit). */
  replayed: boolean;
}

/** R000001, R000002, … per school. Allocated inside the payment's transaction, so there are no gaps. */
async function nextReceiptNumber(tx: Transaction, tenantId: string): Promise<string> {
  const [row] = await tx
    .insert(tenantCounters)
    .values({ tenantId, key: "receipt_number", value: 1 })
    .onConflictDoUpdate({
      target: [tenantCounters.tenantId, tenantCounters.key],
      set: { value: sql`${tenantCounters.value} + 1` },
    })
    .returning({ value: tenantCounters.value });
  return `R${String(row!.value).padStart(6, "0")}`;
}

async function findByKey(database: Database, ctx: TenantContext, key: string) {
  return withTenant(database, scope(ctx), async (tx) => {
    const [row] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.tenantId, ctx.tenant.id), eq(payments.idempotencyKey, key)));
    return row ?? null;
  });
}

function replay(
  existing: typeof payments.$inferSelect,
  data: { studentId: string; amount: number },
): RecordedPayment {
  if (existing.studentId !== data.studentId || existing.amountPesewas !== data.amount)
    throw new DomainError(
      "duplicate_submission",
      "This form was already used for another payment. Reload the page.",
    );
  return { paymentId: existing.id, receiptNumber: existing.receiptNumber, replayed: true };
}

export interface NewPayment {
  tenantId: string;
  studentId: string;
  amountPesewas: number;
  method: PaymentMethod;
  reference: string | null;
  payerName: string | null;
  paidOn: string;
  idempotencyKey: string;
  /** Null when the system recorded it (e.g. a Mobile Money confirmation processed by the worker). */
  recordedByUserId: string | null;
  /** The provisional receipt given while offline, when the payment was taken without a connection. */
  provisionalReference?: string | null;
}

/**
 * The one way a payment is written: receipt number, payment row, ledger credit and audit event, inside
 * the caller's tenant transaction. Callers check permissions, scope and validation first.
 */
export async function insertPayment(
  tx: Transaction,
  p: NewPayment,
): Promise<{ paymentId: string; receiptNumber: string }> {
  const [term] = await tx
    .select({ id: terms.id })
    .from(terms)
    .where(and(eq(terms.tenantId, p.tenantId), eq(terms.isCurrent, true)));
  const receiptNumber = await nextReceiptNumber(tx, p.tenantId);
  const [payment] = await tx
    .insert(payments)
    .values({
      tenantId: p.tenantId,
      studentId: p.studentId,
      receiptNumber,
      amountPesewas: p.amountPesewas,
      method: p.method,
      reference: p.reference,
      payerName: p.payerName,
      paidOn: p.paidOn,
      idempotencyKey: p.idempotencyKey,
      recordedByUserId: p.recordedByUserId,
      provisionalReference: p.provisionalReference ?? null,
    })
    .returning({ id: payments.id });
  await tx.insert(ledgerEntries).values({
    tenantId: p.tenantId,
    studentId: p.studentId,
    termId: term?.id ?? null,
    kind: "payment",
    description: `Payment, receipt ${receiptNumber} (${METHOD_LABELS[p.method]})`,
    amountPesewas: -p.amountPesewas,
    paymentId: payment!.id,
    effectiveOn: p.paidOn,
    recordedByUserId: p.recordedByUserId,
  });
  await recordAudit(tx, {
    tenantId: p.tenantId,
    actorUserId: p.recordedByUserId,
    action: "payment.recorded",
    entityType: "payment",
    entityId: payment!.id,
    metadata: {
      receipt: receiptNumber,
      amountPesewas: p.amountPesewas,
      method: p.method,
      ...(p.provisionalReference ? { provisional: p.provisionalReference } : {}),
    },
  });
  // The family's SMS receipt, if the school sends them (same transaction: only if the payment is saved).
  await queuePaymentReceipt(tx, { ...p, receiptNumber });
  return { paymentId: payment!.id, receiptNumber };
}

/**
 * FIN-07: a bank slip, transfer or cheque number already on a payment (not voided) is usually the same
 * money entered twice. The person is told where it was used and must confirm it is a different payment.
 */
export async function assertReferenceUnused(
  tx: Transaction,
  tenantId: string,
  method: PaymentMethod,
  reference: string,
): Promise<void> {
  const [used] = await tx
    .select({
      receiptNumber: payments.receiptNumber,
      paidOn: payments.paidOn,
      first: students.firstName,
      last: students.lastName,
    })
    .from(payments)
    .innerJoin(students, eq(students.id, payments.studentId))
    .where(
      and(
        eq(payments.tenantId, tenantId),
        eq(payments.method, method),
        sql`lower(trim(${payments.reference})) = ${reference.trim().toLowerCase()}`,
        sql`not exists (select 1 from ${paymentVoids} v where v.payment_id = ${payments.id})`,
      ),
    )
    .limit(1);
  if (used)
    throw new DomainError(
      "duplicate_reference",
      `Reference ${reference.trim()} is already on receipt ${used.receiptNumber} (${used.first} ${used.last}, ${used.paidOn}). If this is a different payment, confirm it and save again.`,
      "reference",
    );
}

/**
 * Records money received and credits the student's account in one transaction. Submitting the same
 * form twice (same idempotency key) returns the first payment instead of recording another.
 */
export async function recordPayment(
  database: Database,
  ctx: TenantContext,
  input: unknown,
): Promise<RecordedPayment> {
  assertAllowed(ctx, "payments.record");
  const data = recordSchema(ctx.tenant.currencyCode).parse(input);
  const today = todayIn(ctx.tenant.timezone);
  if (data.paidOn > today)
    throw new DomainError("future_date", "The payment date cannot be in the future.", "paidOn");

  const existing = await findByKey(database, ctx, data.idempotencyKey);
  if (existing) return replay(existing, data);

  try {
    return await withTenant(database, scope(ctx), async (tx) => {
      const student = await loadFinanceStudent(tx, ctx, data.studentId);
      if (!student) throw new DomainError("student_not_found", "Student not found.");
      if (data.reference && !data.confirmDuplicate)
        await assertReferenceUnused(tx, ctx.tenant.id, data.method, data.reference);
      const recorded = await insertPayment(tx, {
        tenantId: ctx.tenant.id,
        studentId: student.id,
        amountPesewas: data.amount,
        method: data.method,
        reference: data.reference ?? null,
        payerName: data.payerName ?? null,
        paidOn: data.paidOn,
        idempotencyKey: data.idempotencyKey,
        recordedByUserId: ctx.userId,
        provisionalReference: data.provisionalReference ?? null,
      });
      return { ...recorded, replayed: false };
    });
  } catch (error) {
    // Two submissions raced: the loser's transaction rolled back (and its receipt number with it).
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
      const winner = await findByKey(database, ctx, data.idempotencyKey);
      if (winner) return replay(winner, data);
    }
    throw error;
  }
}

const voidSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, "Say why this receipt is being voided.")
    .max(120, "Use 120 characters or fewer."),
});

/** Voids a receipt: the payment is marked void and its credit to the account reversed. */
export async function voidPayment(
  database: Database,
  ctx: TenantContext,
  paymentId: string,
  input: unknown,
): Promise<void> {
  assertAllowed(ctx, "payments.void");
  const { reason } = voidSchema.parse(input);
  if (!z.string().uuid().safeParse(paymentId).success)
    throw new DomainError("not_found", "Receipt not found.");
  await withTenant(database, scope(ctx), async (tx) => {
    const [payment] = await tx
      .select()
      .from(payments)
      .where(and(eq(payments.tenantId, ctx.tenant.id), eq(payments.id, paymentId)));
    if (!payment || !(await loadFinanceStudent(tx, ctx, payment.studentId)))
      throw new DomainError("not_found", "Receipt not found.");
    const [entry] = await tx
      .select()
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.tenantId, ctx.tenant.id),
          eq(ledgerEntries.paymentId, paymentId),
          eq(ledgerEntries.kind, "payment"),
        ),
      );
    await tx
      .insert(paymentVoids)
      .values({ tenantId: ctx.tenant.id, paymentId, reason, voidedByUserId: ctx.userId });
    await tx.insert(ledgerEntries).values({
      tenantId: ctx.tenant.id,
      studentId: payment.studentId,
      termId: entry!.termId,
      kind: "reversal",
      description: `Receipt ${payment.receiptNumber} voided (${reason})`.slice(0, 200),
      amountPesewas: -entry!.amountPesewas,
      reversesEntryId: entry!.id,
      paymentId,
      effectiveOn: todayIn(ctx.tenant.timezone),
      recordedByUserId: ctx.userId,
    });
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "payment.voided",
      entityType: "payment",
      entityId: paymentId,
      metadata: { receipt: payment.receiptNumber, amountPesewas: payment.amountPesewas, reason },
    });
  }).catch((error: unknown) => {
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION)
      throw new DomainError("already_voided", "This receipt has already been voided.");
    throw error;
  });
}

export interface Receipt {
  id: string;
  receiptNumber: string;
  amountPesewas: number;
  method: PaymentMethod;
  reference: string | null;
  payerName: string | null;
  paidOn: string;
  recordedBy: string | null;
  recordedAt: Date;
  student: { id: string; name: string; admissionNumber: string; className: string | null };
  /** The account balance straight after this payment was recorded. */
  balanceAfterPesewas: number;
  voided: { reason: string; at: Date; by: string | null } | null;
}

export async function getReceipt(
  database: Database,
  ctx: TenantContext,
  paymentId: string,
): Promise<Receipt | null> {
  assertAllowed(ctx, "fees.view");
  if (!z.string().uuid().safeParse(paymentId).success) return null;
  return withTenant(database, scope(ctx), async (tx) => {
    const receipt = await readReceipt(tx, ctx.tenant.id, paymentId);
    if (!receipt || !(await loadFinanceStudent(tx, ctx, receipt.student.id))) return null;
    return receipt;
  });
}

/**
 * A receipt inside a tenant transaction, without any access check: callers check that the student is
 * visible (staff scope, or a parent's link to the student).
 */
export async function readReceipt(
  tx: Transaction,
  tenantId: string,
  paymentId: string,
): Promise<Receipt | null> {
  if (!z.string().uuid().safeParse(paymentId).success) return null;
  const [row] = await tx
    .select({ payment: payments, recordedBy: users.name })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.recordedByUserId))
    .where(and(eq(payments.tenantId, tenantId), eq(payments.id, paymentId)));
  if (!row) return null;
  const [student] = await tx
    .select({
      id: students.id,
      firstName: students.firstName,
      lastName: students.lastName,
      admissionNumber: students.admissionNumber,
    })
    .from(students)
    .where(and(eq(students.tenantId, tenantId), eq(students.id, row.payment.studentId)));
  if (!student) return null;
  const [entry] = await tx
    .select({ entryNumber: ledgerEntries.entryNumber })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.paymentId, paymentId), eq(ledgerEntries.kind, "payment")));
  const [balance] = await tx
    .select({ total: sql<string>`coalesce(sum(${ledgerEntries.amountPesewas}), 0)` })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.tenantId, tenantId),
        eq(ledgerEntries.studentId, student.id),
        sql`${ledgerEntries.entryNumber} <= ${entry!.entryNumber}`,
      ),
    );
  const [cls] = await tx
    .select({ name: classes.name })
    .from(enrolments)
    .innerJoin(terms, eq(terms.id, enrolments.termId))
    .innerJoin(classes, eq(classes.id, enrolments.classId))
    .where(and(eq(enrolments.studentId, student.id), eq(terms.isCurrent, true)));
  const [voided] = await tx
    .select({ reason: paymentVoids.reason, at: paymentVoids.voidedAt, by: users.name })
    .from(paymentVoids)
    .leftJoin(users, eq(users.id, paymentVoids.voidedByUserId))
    .where(eq(paymentVoids.paymentId, paymentId));
  const p = row.payment;
  return {
    id: p.id,
    receiptNumber: p.receiptNumber,
    amountPesewas: p.amountPesewas,
    method: p.method,
    reference: p.reference,
    payerName: p.payerName,
    paidOn: p.paidOn,
    recordedBy: row.recordedBy,
    recordedAt: p.recordedAt,
    student: {
      id: student.id,
      name: `${student.firstName} ${student.lastName}`,
      admissionNumber: student.admissionNumber,
      className: cls?.name ?? null,
    },
    balanceAfterPesewas: Number(balance!.total),
    voided: voided ?? null,
  };
}

export interface DayPayment {
  id: string;
  receiptNumber: string;
  studentId: string;
  studentName: string;
  admissionNumber: string;
  method: PaymentMethod;
  reference: string | null;
  amountPesewas: number;
  voided: boolean;
}

export interface PaymentsDay {
  date: string;
  payments: DayPayment[];
  /** Totals of payments not voided, per method and overall. */
  byMethod: { method: PaymentMethod; count: number; totalPesewas: number }[];
  totalPesewas: number;
}

/** Payments received on one day, for counting the cash box and checking bank and Mobile Money records. */
export async function listPaymentsOn(
  database: Database,
  ctx: TenantContext,
  date: string,
): Promise<PaymentsDay> {
  assertAllowed(ctx, "fees.view");
  const day = isoDate.safeParse(date).success ? date : todayIn(ctx.tenant.timezone);
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx
      .select({
        id: payments.id,
        receiptNumber: payments.receiptNumber,
        studentId: payments.studentId,
        firstName: students.firstName,
        lastName: students.lastName,
        admissionNumber: students.admissionNumber,
        method: payments.method,
        reference: payments.reference,
        amountPesewas: payments.amountPesewas,
        voided: sql<boolean>`${paymentVoids.paymentId} is not null`,
      })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .leftJoin(paymentVoids, eq(paymentVoids.paymentId, payments.id))
      .where(
        and(
          eq(payments.tenantId, ctx.tenant.id),
          eq(payments.paidOn, day),
          campusScopeFilter(ctx, payments.studentId),
        ),
      )
      .orderBy(asc(payments.receiptNumber));
    const live = rows.filter((r) => !r.voided);
    return {
      date: day,
      payments: rows.map(({ firstName, lastName, ...r }) => ({
        ...r,
        studentName: `${firstName} ${lastName}`,
      })),
      byMethod: PAYMENT_METHODS.map((method) => {
        const of = live.filter((r) => r.method === method);
        return { method, count: of.length, totalPesewas: sumPesewas(of.map((r) => r.amountPesewas)) };
      }).filter((m) => m.count > 0),
      totalPesewas: sumPesewas(live.map((r) => r.amountPesewas)),
    };
  });
}

export interface PaymentTotals {
  from: string;
  to: string;
  /** Days with payments, in date order. */
  days: { date: string; count: number; totalPesewas: number }[];
  byMethod: { method: PaymentMethod; count: number; totalPesewas: number }[];
  count: number;
  totalPesewas: number;
}

/** The longest period one report covers. */
export const MAX_PERIOD_DAYS = 366;

/** A receipt found by its number (quick find), newest first. */
export interface ReceiptMatch {
  id: string;
  receiptNumber: string;
  studentName: string;
  paidOn: string;
  amountPesewas: number;
  voided: boolean;
}

/**
 * Receipts whose number contains what was typed ("R000123", "123"), for quick find. Same access as the payments
 * list: fees.view, and only students on the campuses the person may see.
 */
export async function findReceipts(
  database: Database,
  ctx: TenantContext,
  query: string,
  limit = 5,
): Promise<ReceiptMatch[]> {
  assertAllowed(ctx, "fees.view");
  const q = query
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 20);
  if (q.length < 2 || !/\d/.test(q)) return [];
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx
      .select({
        id: payments.id,
        receiptNumber: payments.receiptNumber,
        firstName: students.firstName,
        lastName: students.lastName,
        paidOn: payments.paidOn,
        amountPesewas: payments.amountPesewas,
        voided: sql<boolean>`${paymentVoids.paymentId} is not null`,
      })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .leftJoin(paymentVoids, eq(paymentVoids.paymentId, payments.id))
      .where(
        and(
          eq(payments.tenantId, ctx.tenant.id),
          ilike(payments.receiptNumber, `%${q}%`),
          campusScopeFilter(ctx, payments.studentId),
        ),
      )
      .orderBy(desc(payments.paidOn), desc(payments.receiptNumber))
      .limit(Math.min(Math.max(1, limit), 20));
    return rows.map(({ firstName, lastName, ...r }) => ({ ...r, studentName: `${firstName} ${lastName}` }));
  });
}

/**
 * Payments received over a period (voided ones left out), per day and per method: the weekly or termly
 * view of the cash box, and the figures behind "collected" on the school overview.
 */
export async function listPaymentTotals(
  database: Database,
  ctx: TenantContext,
  from: string,
  to: string,
): Promise<PaymentTotals> {
  assertAllowed(ctx, "fees.view");
  if (!isIsoDate(from) || !isIsoDate(to)) throw new DomainError("date_invalid", "Choose valid dates.");
  if (to < from) throw new DomainError("period_invalid", "The period must end on or after its first day.");
  if (daysBetween(from, to) >= MAX_PERIOD_DAYS)
    throw new DomainError("period_too_long", "Choose a period of up to a year.");
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx
      .select({
        date: payments.paidOn,
        method: payments.method,
        count: sql<number>`count(*)::int`,
        total: sql<string>`sum(${payments.amountPesewas})`,
      })
      .from(payments)
      .leftJoin(paymentVoids, eq(paymentVoids.paymentId, payments.id))
      .where(
        and(
          eq(payments.tenantId, ctx.tenant.id),
          sql`${payments.paidOn} between ${from} and ${to}`,
          sql`${paymentVoids.paymentId} is null`,
          campusScopeFilter(ctx, payments.studentId),
        ),
      )
      .groupBy(payments.paidOn, payments.method)
      .orderBy(asc(payments.paidOn));
    const dates = [...new Set(rows.map((r) => r.date))];
    const total = (of: typeof rows) => sumPesewas(of.map((r) => Number(r.total)));
    const count = (of: typeof rows) => of.reduce((n, r) => n + r.count, 0);
    return {
      from,
      to,
      days: dates.map((date) => {
        const of = rows.filter((r) => r.date === date);
        return { date, count: count(of), totalPesewas: total(of) };
      }),
      byMethod: PAYMENT_METHODS.map((method) => {
        const of = rows.filter((r) => r.method === method);
        return { method, count: count(of), totalPesewas: total(of) };
      }).filter((m) => m.count > 0),
      count: count(rows),
      totalPesewas: total(rows),
    };
  });
}

export const ACCOUNTS_PAGE_SIZE = 50;

export interface AccountRow {
  studentId: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  status: StudentStatus;
  balancePesewas: number;
}

export interface AccountsPage {
  rows: AccountRow[];
  total: number;
  page: number;
  /** Across every matching student, not just this page. */
  owedPesewas: number;
  creditPesewas: number;
}

const accountsSchema = z.object({
  q: z.string().trim().max(60).optional(),
  classId: z.string().uuid().optional(),
  owing: z.boolean().optional(),
  page: z.number().int().min(1).max(10_000).optional(),
});

/** Balances of active students (and anyone else with money owed or in credit), largest debt first. */
export async function listAccounts(
  database: Database,
  ctx: TenantContext,
  input: unknown,
): Promise<AccountsPage> {
  assertAllowed(ctx, "fees.view");
  const filters = accountsSchema.parse(input);
  const page = filters.page ?? 1;
  return withTenant(database, scope(ctx), async (tx) => {
    const balances = tx
      .select({
        studentId: ledgerEntries.studentId,
        balance: sql<string>`sum(${ledgerEntries.amountPesewas})`.as("balance"),
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.tenantId, ctx.tenant.id))
      .groupBy(ledgerEntries.studentId)
      .as("balances");
    const current = tx
      .select({ studentId: enrolments.studentId, classId: enrolments.classId, className: classes.name })
      .from(enrolments)
      .innerJoin(terms, and(eq(terms.id, enrolments.termId), eq(terms.isCurrent, true)))
      .innerJoin(classes, eq(classes.id, enrolments.classId))
      .where(eq(enrolments.tenantId, ctx.tenant.id))
      .as("current");
    const balance = sql<number>`coalesce(${balances.balance}, 0)`;
    const conditions: (SQL | undefined)[] = [
      eq(students.tenantId, ctx.tenant.id),
      or(eq(students.status, "active"), sql`${balance} <> 0`),
      campusScopeFilter(ctx, students.id),
      filters.classId ? eq(current.classId, filters.classId) : undefined,
      filters.owing ? sql`${balance} > 0` : undefined,
    ];
    if (filters.q) {
      const like = `%${filters.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conditions.push(
        or(
          ilike(students.firstName, like),
          ilike(students.lastName, like),
          ilike(students.admissionNumber, like),
          ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, like),
        ),
      );
    }
    const where = and(...conditions);
    const base = () =>
      tx
        .select({
          studentId: students.id,
          firstName: students.firstName,
          lastName: students.lastName,
          admissionNumber: students.admissionNumber,
          status: students.status,
          className: current.className,
          balance: sql<string>`${balance}`,
        })
        .from(students)
        .leftJoin(balances, eq(balances.studentId, students.id))
        .leftJoin(current, eq(current.studentId, students.id))
        .where(where);
    const rows = await base()
      .orderBy(desc(balance), asc(students.lastName), asc(students.firstName))
      .limit(ACCOUNTS_PAGE_SIZE)
      .offset((page - 1) * ACCOUNTS_PAGE_SIZE);
    const [totals] = await tx
      .select({
        total: sql<number>`count(*)::int`,
        owed: sql<string>`coalesce(sum(greatest(${balance}, 0)), 0)`,
        credit: sql<string>`coalesce(sum(greatest(-${balance}, 0)), 0)`,
      })
      .from(students)
      .leftJoin(balances, eq(balances.studentId, students.id))
      .leftJoin(current, eq(current.studentId, students.id))
      .where(where);
    return {
      rows: rows.map((r) => ({
        studentId: r.studentId,
        name: `${r.firstName} ${r.lastName}`,
        admissionNumber: r.admissionNumber,
        className: r.className,
        status: r.status,
        balancePesewas: Number(r.balance),
      })),
      total: totals?.total ?? 0,
      page,
      owedPesewas: Number(totals?.owed ?? 0),
      creditPesewas: Number(totals?.credit ?? 0),
    };
  });
}

export interface RosterStudent {
  id: string;
  name: string;
  admissionNumber: string;
  className: string | null;
  balancePesewas: number;
}

/**
 * Active students with their class this term and balance, for taking payments without a connection (the
 * page keeps this list; names and balances only). Campus scope applies.
 */
export async function listPaymentRoster(database: Database, ctx: TenantContext): Promise<RosterStudent[]> {
  assertAllowed(ctx, "payments.record");
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx.execute<{
      id: string;
      name: string;
      admission_number: string;
      class_name: string | null;
      balance: string;
    }>(sql`
      select s.id, s.first_name || ' ' || s.last_name as name, s.admission_number, c.name as class_name,
        coalesce((select sum(l.amount_pesewas) from ledger_entries l where l.student_id = s.id), 0)::text as balance
      from students s
      left join enrolments e on e.student_id = s.id
        and e.term_id = (select id from terms where tenant_id = ${ctx.tenant.id} and is_current)
      left join classes c on c.id = e.class_id
      where s.tenant_id = ${ctx.tenant.id} and s.status = 'active'
        and ${campusScopeFilter(ctx, sql.raw("s.id") as never) ?? sql`true`}
      order by s.last_name, s.first_name
      limit 5000`);
    return rows.rows.map((r) => ({
      id: r.id,
      name: r.name,
      admissionNumber: r.admission_number,
      className: r.class_name,
      balancePesewas: Number(r.balance),
    }));
  });
}

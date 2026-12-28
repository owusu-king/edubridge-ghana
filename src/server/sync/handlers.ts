import "server-only";
import { z } from "zod";
import { saveScores } from "../assessment/scores";
import { syncAnyRegister } from "../attendance/lessons";
import { createStudent, createStudentSchema, findPossibleDuplicates } from "../students/service";
import { withTenant } from "../db/context";
import { DomainError } from "../errors";
import { recordPayment } from "../fees/payments";
import { readPreferences } from "../tenancy/preferences";
import { applyTripAction } from "../transport/trips";
import type { OperationHandler, OperationKind } from "./protocol";

/**
 * What each operation kind does. Every handler calls the service the web screens use; the protocol adds
 * idempotency and the outcome format around it.
 */

/**
 * A class register, or a lesson register when the payload names a period: marks with the version each was
 * made from (as the offline register screen sends).
 */
const attendanceRegister: OperationHandler = async (database, ctx, payload, op) => {
  const input =
    payload && typeof payload === "object"
      ? { source: "offline", recordedAt: op.recordedAt, ...(payload as Record<string, unknown>) }
      : payload;
  const result = await syncAnyRegister(database, ctx, input);
  return {
    status: result.conflicts.length ? "conflict" : "applied",
    result: result as unknown as Record<string, unknown>,
  };
};

const scoresPayload = z.object({
  termId: z.string().uuid(),
  classId: z.string().uuid(),
  subjectId: z.string().uuid(),
  /** Each changed mark with what the sheet showed when the device read it. */
  cells: z.array(z.unknown()).min(1).max(2000),
});

/** Marks on a score sheet: each applies only if the mark is still what the device saw. */
const assessmentScores: OperationHandler = async (database, ctx, payload) => {
  const p = scoresPayload.parse(payload);
  const result = await saveScores(database, ctx, p.termId, p.classId, p.subjectId, { cells: p.cells });
  return {
    status: result.conflicts || result.locked ? "conflict" : "applied",
    result: result as unknown as Record<string, unknown>,
  };
};

const registerPayload = createStudentSchema.extend({
  /** Set after the person has seen the possible duplicates and confirmed this is a different child. */
  confirmDuplicate: z.boolean().optional(),
});

/**
 * A student registered on a device (possibly offline). The school assigns the admission number. If a
 * student with the same name (and date of birth, when known) is already on record, nothing is created
 * until the person confirms it is a different child, so an offline registration never silently duplicates
 * one made meanwhile at the office.
 */
const studentRegister: OperationHandler = async (database, ctx, payload) => {
  const { confirmDuplicate, ...input } = registerPayload.parse(payload);
  if (!confirmDuplicate) {
    const duplicates = await findPossibleDuplicates(database, ctx, input);
    if (duplicates.length) return { status: "conflict", result: { possibleDuplicates: duplicates } };
  }
  const created = await createStudent(database, ctx, input);
  return { status: "applied", result: created };
};

const paymentPayload = z.object({
  studentId: z.string().uuid(),
  amount: z.string().max(20),
  method: z.string(),
  reference: z.string().max(60).optional(),
  payerName: z.string().max(120).optional(),
  paidOn: z.string(),
  provisionalReference: z.string(),
  /** Set after the person has seen the reference was used before and confirmed it is another payment. */
  confirmDuplicate: z.boolean().optional(),
});

/**
 * A payment taken without a connection, with a provisional receipt (only where the Proprietor allows it).
 * The operation id is the payment's idempotency key, so it is recorded once, with the school's next official
 * receipt number, through the same code as a payment taken online: closed periods, permissions and the
 * duplicate-reference check all apply. A reference used before comes back for the person to confirm.
 */
const paymentRecord: OperationHandler = async (database, ctx, payload, op) => {
  const p = paymentPayload.parse(payload);
  const prefs = await withTenant(database, { tenantId: ctx.tenant.id, userId: ctx.userId }, (tx) =>
    readPreferences(tx, ctx.tenant.id),
  );
  if (!prefs.offlineReceiptsEnabled)
    throw new DomainError(
      "offline_receipts_off",
      "The Proprietor has not allowed payments to be taken offline.",
    );
  try {
    const recorded = await recordPayment(database, ctx, { ...p, idempotencyKey: op.id });
    return {
      status: "applied",
      result: { receiptNumber: recorded.receiptNumber, paymentId: recorded.paymentId },
    };
  } catch (error) {
    if (error instanceof DomainError && error.code === "duplicate_reference")
      return { status: "conflict", result: { duplicateReference: error.message } };
    throw error;
  }
};

/**
 * One thing done on a bus trip (TRN-05), with the time it was done on the phone. The same child marked on two phones
 * is not an error: the first mark counts and the second changes nothing.
 */
const transportTrip: OperationHandler = async (database, ctx, payload, op) => ({
  status: "applied",
  result: {
    ...(await applyTripAction(database, ctx, payload, op.recordedAt ? new Date(op.recordedAt) : undefined)),
    // So the phone knows whether the list it shows was read before or after this.
    at: new Date().toISOString(),
  },
});

export const SYNC_HANDLERS: Record<OperationKind, OperationHandler> = {
  "payment.record": paymentRecord,
  "attendance.register": attendanceRegister,
  "assessment.scores": assessmentScores,
  "student.register": studentRegister,
  "transport.trip": transportTrip,
};

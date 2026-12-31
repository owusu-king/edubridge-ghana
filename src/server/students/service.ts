import "server-only";
import { localizePhoneField, normalizePhone } from "@/lib/phone";
import {
  ENROLLED_STATUSES,
  STATUS_CHANGES,
  STUDENT_STATUS_LABELS,
  STUDENT_STATUSES,
  type StudentStatus,
} from "@/lib/students";
import { and, asc, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { recordAudit } from "../audit/record";
import { allowed, assertAllowed } from "../authz/permissions";
import type { Database, Transaction } from "../db/client";
import { withTenant } from "../db/context";
import {
  academicYears,
  classes,
  enrolments,
  guardians,
  levels,
  memberships,
  studentGuardians,
  students,
  tenantCounters,
  tenantEntitlements,
  terms,
} from "../db/schema";
import { addGuardianSchema, linkGuardianInTx } from "./guardian-links";
import { DomainError, PG_UNIQUE_VIOLATION, pgConstraint, pgErrorCode } from "../errors";
import { readPreferences } from "../tenancy/preferences";
import type { TenantContext } from "../tenancy/service";

export const PAGE_SIZE = 50;
const scope = (ctx: TenantContext) => ({
  tenantId: ctx.tenant.id,
  userId: ctx.userId,
  supportGrantId: ctx.support?.grantId,
});

/** Treats blank form values as missing. Optional at the key level, so the field may be omitted. */
const blank = (v: unknown) => (v === "" || v === null ? undefined : v);
const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blank, schema.optional()).optional();

export const studentSchema = z.object({
  firstName: z.string().trim().min(1, "Enter the first name.").max(60, "Use 60 characters or fewer."),
  otherNames: optional(z.string().trim().max(60, "Use 60 characters or fewer.")),
  lastName: z.string().trim().min(1, "Enter the surname.").max(60, "Use 60 characters or fewer."),
  preferredName: optional(z.string().trim().max(60, "Use 60 characters or fewer.")),
  sex: z.enum(["female", "male"], { message: "Choose female or male." }),
  dateOfBirth: optional(
    z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date.")
      .refine((d) => d < new Date().toISOString().slice(0, 10), "The date of birth must be in the past."),
  ),
  admissionNumber: optional(z.string().trim().max(30, "Use 30 characters or fewer.")),
});

export const createStudentSchema = studentSchema.extend({
  classId: optional(z.string().uuid("Choose a class.")),
  /** Optional first guardian, saved in the same transaction as the student. */
  guardian: addGuardianSchema.optional(),
});

export interface StudentRow {
  id: string;
  admissionNumber: string;
  fullName: string;
  sex: "female" | "male";
  status: StudentStatus;
  className: string | null;
  /** Whether there is a photo to show (served at students/[id]/photo). */
  photo: boolean;
  classId: string | null;
  primaryContact: { name: string; phone: string | null } | null;
}

export function fullName(s: { firstName: string; otherNames: string | null; lastName: string }): string {
  return [s.firstName, s.otherNames, s.lastName].filter(Boolean).join(" ");
}

async function currentTermId(tx: Transaction, tenantId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: terms.id })
    .from(terms)
    .where(and(eq(terms.tenantId, tenantId), eq(terms.isCurrent, true)));
  return row?.id ?? null;
}

/**
 * Class ids the context may see students of, or null for "all". Teachers: classes where they are class
 * teacher. Campus-scoped staff: classes at their campuses.
 */
/** Classes whose students this member may see (null: every class). */
export async function visibleClassIds(tx: Transaction, ctx: TenantContext): Promise<string[] | null> {
  const viewAll = allowed(ctx, "students.view_all");
  if (viewAll && ctx.campusIds === null) return null;
  const conditions: SQL[] = [eq(classes.tenantId, ctx.tenant.id)];
  if (ctx.campusIds !== null)
    conditions.push(
      inArray(
        classes.campusId,
        ctx.campusIds.length ? ctx.campusIds : ["00000000-0000-0000-0000-000000000000"],
      ),
    );
  if (!viewAll) {
    const [membership] = await tx
      .select({ id: memberships.id })
      .from(memberships)
      .where(and(eq(memberships.tenantId, ctx.tenant.id), eq(memberships.userId, ctx.userId)));
    conditions.push(
      eq(classes.classTeacherMembershipId, membership?.id ?? "00000000-0000-0000-0000-000000000000"),
    );
  }
  const rows = await tx
    .select({ id: classes.id })
    .from(classes)
    .where(and(...conditions));
  return rows.map((r) => r.id);
}

/** Next admission number (0001, 0002, …), skipping any number already used, e.g. by imported records. */
export async function nextAdmissionNumber(tx: Transaction, tenantId: string): Promise<string> {
  // The school's format (SIS-01): an optional prefix and a number of digits.
  const prefs = await readPreferences(tx, tenantId);
  for (;;) {
    const [row] = await tx
      .insert(tenantCounters)
      .values({ tenantId, key: "admission_number", value: 1 })
      .onConflictDoUpdate({
        target: [tenantCounters.tenantId, tenantCounters.key],
        set: { value: sql`${tenantCounters.value} + 1` },
      })
      .returning({ value: tenantCounters.value });
    const candidate = `${prefs.admissionPrefix ?? ""}${String(row!.value).padStart(prefs.admissionDigits, "0")}`;
    const [taken] = await tx
      .select({ id: students.id })
      .from(students)
      .where(and(eq(students.tenantId, tenantId), eq(students.admissionNumber, candidate)));
    if (!taken) return candidate;
  }
}

async function assertClass(tx: Transaction, ctx: TenantContext, classId: string): Promise<void> {
  const [cls] = await tx
    .select({ id: classes.id, campusId: classes.campusId })
    .from(classes)
    .where(and(eq(classes.tenantId, ctx.tenant.id), eq(classes.id, classId), eq(classes.status, "active")));
  if (!cls) throw new DomainError("class_invalid", "Choose an active class.", "classId");
  if (ctx.campusIds !== null && !ctx.campusIds.includes(cls.campusId)) {
    throw new DomainError(
      "campus_scope",
      "You can only place students in classes at your campuses.",
      "classId",
    );
  }
}

/** A unique violation on guardians (same new phone added concurrently) is a retry, not a duplicate admission number. */
function mapRaceSafe(error: unknown): unknown {
  const constraint = (error as { cause?: { constraint?: string } }).cause?.constraint;
  if (constraint === "guardians_tenant_phone_unique") {
    return new DomainError(
      "retry",
      "This phone number was just added by someone else. Please try again.",
      "guardianPhone",
    );
  }
  return error;
}

function mapUnique(error: unknown): never {
  if (error instanceof DomainError) throw error;
  if (pgErrorCode(error) === PG_UNIQUE_VIOLATION && pgConstraint(error) === "students_tenant_learner_unique")
    throw new DomainError(
      "learner_already_here",
      "This child already has a record here. Find them under Students and make them active again.",
    );
  if (pgErrorCode(error) === PG_UNIQUE_VIOLATION) {
    throw new DomainError(
      "admission_taken",
      "Another student already has this admission number.",
      "admissionNumber",
    );
  }
  throw error;
}

/**
 * The plan's student limit (active students). Taken under a per-school lock, so two people adding students
 * at once cannot pass it together. No plan row, or no limit set, means no limit.
 */
export async function assertStudentCapacity(
  tx: Transaction,
  tenantId: string,
  adding: number,
): Promise<void> {
  if (adding <= 0) return;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"student-capacity:" + tenantId}, 0))`);
  const [plan] = await tx
    .select({ max: tenantEntitlements.maxStudents })
    .from(tenantEntitlements)
    .where(eq(tenantEntitlements.tenantId, tenantId));
  if (plan?.max === null || plan?.max === undefined) return;
  const [count] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(students)
    .where(and(eq(students.tenantId, tenantId), eq(students.status, "active")));
  const active = count?.n ?? 0;
  if (active + adding > plan.max) {
    const room = Math.max(0, plan.max - active);
    throw new DomainError(
      "student_limit",
      `Your plan allows ${plan.max.toLocaleString("en-GH")} active students and you have ${active.toLocaleString("en-GH")}` +
        (room > 0 ? `, so ${room} more can be added.` : ".") +
        " Ask EduBridge to raise the limit, or withdraw students who have left.",
    );
  }
}

export async function createStudent(
  database: Database,
  ctx: TenantContext,
  input: unknown,
  /** A transferred child keeps their learner identity (Transfer Passport). */
  options: { learnerId?: string } = {},
): Promise<{ id: string; admissionNumber: string }> {
  assertAllowed(ctx, "students.manage");
  // A guardian's number in the school's national form is read in its country (see localizePhoneField).
  const guardian = (input as { guardian?: unknown } | null)?.guardian;
  const data = createStudentSchema.parse(
    guardian && typeof guardian === "object"
      ? { ...(input as object), guardian: localizePhoneField(guardian, ctx.tenant.countryCode) }
      : input,
  );
  return withTenant(database, scope(ctx), async (tx) => {
    await assertStudentCapacity(tx, ctx.tenant.id, 1);
    let termId: string | null = null;
    if (data.classId) {
      await assertClass(tx, ctx, data.classId);
      termId = await currentTermId(tx, ctx.tenant.id);
      if (!termId)
        throw new DomainError(
          "no_current_term",
          "Set the current term in Settings, Calendar first.",
          "classId",
        );
    }
    const admissionNumber = data.admissionNumber ?? (await nextAdmissionNumber(tx, ctx.tenant.id));
    const [student] = await tx
      .insert(students)
      .values({
        tenantId: ctx.tenant.id,
        admissionNumber,
        firstName: data.firstName,
        otherNames: data.otherNames ?? null,
        lastName: data.lastName,
        preferredName: data.preferredName ?? null,
        sex: data.sex,
        dateOfBirth: data.dateOfBirth ?? null,
        admittedOn: new Date().toISOString().slice(0, 10),
        ...(options.learnerId ? { learnerId: options.learnerId } : {}),
      })
      .returning({ id: students.id });
    if (data.classId && termId) {
      await tx
        .insert(enrolments)
        .values({ tenantId: ctx.tenant.id, studentId: student!.id, termId, classId: data.classId });
    }
    if (data.guardian) await linkGuardianInTx(tx, ctx, student!.id, data.guardian);
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "student.created",
      entityType: "student",
      entityId: student!.id,
      metadata: { admissionNumber },
    });
    return { id: student!.id, admissionNumber };
  }).catch((error: unknown) => mapUnique(mapRaceSafe(error)));
}

export interface ListStudentsInput {
  q?: string;
  classId?: string;
  status?: StudentStatus;
  page?: number;
}

/**
 * Students with a guardian whose phone matches what was typed (SIS-09): a full number in any common form
 * (024 123 4567, +233 24 123 4567), or at least 6 consecutive digits of it.
 */
function guardianPhoneMatch(q: string): SQL | undefined {
  const digits = q.replace(/\D/g, "");
  if (digits.length < 6 || /[A-Za-z]/.test(q)) return undefined;
  const full = normalizePhone(q);
  const local = digits.replace(/^0/, "");
  return sql`exists (
    select 1 from ${studentGuardians}
    join ${guardians} on ${guardians.id} = ${studentGuardians.guardianId}
    where ${studentGuardians.studentId} = ${students.id}
      and (${full ? sql`${guardians.phone} = ${full} or ` : sql``}${guardians.phone} like ${`%${local}%`})
  )`;
}

export async function listStudents(
  database: Database,
  ctx: TenantContext,
  input: ListStudentsInput = {},
): Promise<{ rows: StudentRow[]; total: number; page: number; termName: string | null }> {
  assertAllowed(ctx, "students.view");
  const page = Math.max(1, Math.floor(input.page ?? 1));
  return withTenant(database, scope(ctx), async (tx) => {
    const [term] = await tx
      .select({ id: terms.id, name: terms.name, yearName: academicYears.name })
      .from(terms)
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .where(and(eq(terms.tenantId, ctx.tenant.id), eq(terms.isCurrent, true)));
    const visible = await visibleClassIds(tx, ctx);
    const conditions: SQL[] = [
      eq(students.tenantId, ctx.tenant.id),
      eq(students.status, input.status ?? "active"),
    ];
    const q = input.q?.trim().slice(0, 60);
    if (q) {
      const pattern = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      conditions.push(
        or(
          ilike(students.firstName, pattern),
          ilike(students.lastName, pattern),
          ilike(students.otherNames, pattern),
          ilike(students.admissionNumber, pattern),
          ilike(students.preferredName, pattern),
          ilike(sql`${students.firstName} || ' ' || ${students.lastName}`, pattern),
          guardianPhoneMatch(q),
        )!,
      );
    }
    if (input.classId && z.string().uuid().safeParse(input.classId).success)
      conditions.push(eq(enrolments.classId, input.classId));
    if (input.classId === "none") conditions.push(isNull(enrolments.id));
    if (visible !== null) {
      conditions.push(
        inArray(enrolments.classId, visible.length ? visible : ["00000000-0000-0000-0000-000000000000"]),
      );
    }
    const base = tx
      .select({
        id: students.id,
        admissionNumber: students.admissionNumber,
        firstName: students.firstName,
        otherNames: students.otherNames,
        lastName: students.lastName,
        sex: students.sex,
        status: students.status,
        photoFileId: students.photoFileId,
        classId: classes.id,
        className: classes.name,
        guardianName: guardians.fullName,
        guardianPhone: guardians.phone,
        total: sql<number>`count(*) over ()::int`,
      })
      .from(students)
      .leftJoin(
        enrolments,
        and(
          eq(enrolments.studentId, students.id),
          eq(enrolments.termId, term?.id ?? "00000000-0000-0000-0000-000000000000"),
        ),
      )
      .leftJoin(classes, eq(classes.id, enrolments.classId))
      .leftJoin(
        studentGuardians,
        and(eq(studentGuardians.studentId, students.id), eq(studentGuardians.isPrimary, true)),
      )
      .leftJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
      .where(and(...conditions))
      .orderBy(asc(students.lastName), asc(students.firstName), asc(students.admissionNumber))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE);
    const rows = await base;
    return {
      rows: rows.map((r) => ({
        id: r.id,
        admissionNumber: r.admissionNumber,
        fullName: fullName(r),
        sex: r.sex,
        status: r.status,
        photo: r.photoFileId !== null,
        classId: r.classId,
        className: r.className,
        primaryContact: r.guardianName ? { name: r.guardianName, phone: r.guardianPhone } : null,
      })),
      total: rows[0]?.total ?? 0,
      page,
      termName: term ? `${term.name}, ${term.yearName}` : null,
    };
  });
}

export interface StudentDetail {
  id: string;
  admissionNumber: string;
  firstName: string;
  otherNames: string | null;
  preferredName: string | null;
  /** Whether a photograph is on file. */
  photo: boolean;
  /** Why the student left or was suspended. */
  statusReason: string | null;
  lastName: string;
  fullName: string;
  sex: "female" | "male";
  dateOfBirth: string | null;
  admittedOn: string | null;
  status: StudentStatus;
  currentClass: { id: string; name: string } | null;
  history: { termName: string; yearName: string; className: string; levelName: string }[];
}

export async function getStudent(
  database: Database,
  ctx: TenantContext,
  studentId: string,
): Promise<StudentDetail | null> {
  assertAllowed(ctx, "students.view");
  if (!z.string().uuid().safeParse(studentId).success) return null;
  return withTenant(database, scope(ctx), async (tx) => {
    const [student] = await tx
      .select()
      .from(students)
      .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, studentId)));
    if (!student) return null;
    const history = await tx
      .select({
        termId: terms.id,
        isCurrent: terms.isCurrent,
        termName: terms.name,
        yearName: academicYears.name,
        classId: classes.id,
        className: classes.name,
        levelName: levels.name,
      })
      .from(enrolments)
      .innerJoin(terms, eq(terms.id, enrolments.termId))
      .innerJoin(academicYears, eq(academicYears.id, terms.academicYearId))
      .innerJoin(classes, eq(classes.id, enrolments.classId))
      .innerJoin(levels, eq(levels.id, classes.levelId))
      .where(and(eq(enrolments.tenantId, ctx.tenant.id), eq(enrolments.studentId, student.id)))
      .orderBy(desc(terms.startsOn));
    const current = history.find((h) => h.isCurrent);
    // Same visibility rule as the list: restricted staff only see students in their classes this term.
    const visible = await visibleClassIds(tx, ctx);
    if (visible !== null && (!current || !visible.includes(current.classId))) return null;
    return {
      id: student.id,
      admissionNumber: student.admissionNumber,
      firstName: student.firstName,
      otherNames: student.otherNames,
      preferredName: student.preferredName,
      photo: student.photoFileId !== null,
      statusReason: student.leftReason,
      lastName: student.lastName,
      fullName: fullName(student),
      sex: student.sex,
      dateOfBirth: student.dateOfBirth,
      admittedOn: student.admittedOn,
      status: student.status,
      currentClass: current ? { id: current.classId, name: current.className } : null,
      history: history.map(({ termName, yearName, className, levelName }) => ({
        termName,
        yearName,
        className,
        levelName,
      })),
    };
  });
}

async function loadStudent(tx: Transaction, ctx: TenantContext, studentId: string) {
  if (!z.string().uuid().safeParse(studentId).success)
    throw new DomainError("student_not_found", "Student not found.");
  const [student] = await tx
    .select()
    .from(students)
    .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, studentId)))
    .for("update");
  if (!student) throw new DomainError("student_not_found", "Student not found.");
  return student;
}

export async function updateStudent(
  database: Database,
  ctx: TenantContext,
  studentId: string,
  input: unknown,
): Promise<void> {
  assertAllowed(ctx, "students.manage");
  const data = studentSchema.parse(input);
  await withTenant(database, scope(ctx), async (tx) => {
    const before = await loadStudent(tx, ctx, studentId);
    const next = {
      firstName: data.firstName,
      otherNames: data.otherNames ?? null,
      preferredName: data.preferredName ?? null,
      lastName: data.lastName,
      sex: data.sex,
      dateOfBirth: data.dateOfBirth ?? null,
      admissionNumber: data.admissionNumber ?? before.admissionNumber,
    };
    await tx
      .update(students)
      .set({ ...next, updatedAt: new Date() })
      .where(eq(students.id, before.id));
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of [
      "firstName",
      "otherNames",
      "preferredName",
      "lastName",
      "sex",
      "dateOfBirth",
      "admissionNumber",
    ] as const) {
      if ((before[key] ?? null) !== (next[key] ?? null)) changes[key] = { from: before[key], to: next[key] };
    }
    if (Object.keys(changes).length) {
      await recordAudit(tx, {
        tenantId: ctx.tenant.id,
        actorUserId: ctx.userId,
        action: "student.updated",
        entityType: "student",
        entityId: before.id,
        metadata: { changes },
      });
    }
  }).catch(mapUnique);
}

/** Places a student in a class for the current term, or moves them to another class. */
export async function assignClass(
  database: Database,
  ctx: TenantContext,
  studentId: string,
  classId: string,
): Promise<void> {
  assertAllowed(ctx, "students.manage");
  await withTenant(database, scope(ctx), async (tx) => {
    const student = await loadStudent(tx, ctx, studentId);
    if (student.status !== "active")
      throw new DomainError("student_inactive", "Only active students can be placed in a class.");
    if (!z.string().uuid().safeParse(classId).success)
      throw new DomainError("class_invalid", "Choose a class.", "classId");
    await assertClass(tx, ctx, classId);
    const termId = await currentTermId(tx, ctx.tenant.id);
    if (!termId)
      throw new DomainError(
        "no_current_term",
        "Set the current term in Settings → Calendar first.",
        "classId",
      );
    const [existing] = await tx
      .select()
      .from(enrolments)
      .where(and(eq(enrolments.termId, termId), eq(enrolments.studentId, student.id)));
    if (existing?.classId === classId) return;
    await tx
      .insert(enrolments)
      .values({ tenantId: ctx.tenant.id, studentId: student.id, termId, classId })
      .onConflictDoUpdate({
        target: [enrolments.termId, enrolments.studentId],
        set: { classId, updatedAt: new Date() },
      });
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: existing ? "student.class_changed" : "student.enrolled",
      entityType: "student",
      entityId: student.id,
      metadata: { from: existing?.classId ?? null, to: classId, termId },
    });
  });
}

/** Withdrawn and graduated students keep their records; they drop out of class lists and billing. */
/**
 * Changes a student's status (SIS-03) along the allowed transitions, with the reason recorded. Suspended
 * students stay in their class (and are billed); students who leave (withdrawn, transferred, graduated)
 * leave this term's class. Reactivating needs room under the plan's student limit.
 */
export async function setStudentStatus(
  database: Database,
  ctx: TenantContext,
  studentId: string,
  status: StudentStatus,
  reason?: string | null,
): Promise<void> {
  assertAllowed(ctx, "students.manage");
  const parsed = z.enum(STUDENT_STATUSES).parse(status);
  const why = z
    .string()
    .trim()
    .max(200, "Use 200 characters or fewer.")
    .optional()
    .nullable()
    .parse(reason ?? null);
  await withTenant(database, scope(ctx), async (tx) => {
    const student = await loadStudent(tx, ctx, studentId);
    if (student.status === parsed) return;
    if (!STATUS_CHANGES[student.status].includes(parsed))
      throw new DomainError(
        "status_change_invalid",
        `A ${STUDENT_STATUS_LABELS[student.status].toLowerCase()} student cannot become ${STUDENT_STATUS_LABELS[parsed].toLowerCase()}.`,
        "status",
      );
    if (parsed === "active" && !ENROLLED_STATUSES.includes(student.status))
      await assertStudentCapacity(tx, ctx.tenant.id, 1);
    await tx
      .update(students)
      .set({
        status: parsed,
        leftReason: parsed === "active" ? null : (why ?? null),
        statusChangedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(students.id, student.id));
    if (!ENROLLED_STATUSES.includes(parsed)) {
      // Leave the current term's class so the student is not counted there.
      const termId = await currentTermId(tx, ctx.tenant.id);
      if (termId)
        await tx
          .delete(enrolments)
          .where(and(eq(enrolments.termId, termId), eq(enrolments.studentId, student.id)));
    }
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: `student.${parsed === "active" ? "reactivated" : parsed}`,
      entityType: "student",
      entityId: student.id,
      metadata: { from: student.status, to: parsed, reason: why ?? null },
    });
  });
}

/** Active classes the context may place students in, for pickers. */
export async function listClassOptions(
  database: Database,
  ctx: TenantContext,
): Promise<{ id: string; name: string; levelName: string }[]> {
  assertAllowed(ctx, "students.view");
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx
      .select({ id: classes.id, name: classes.name, levelName: levels.name, campusId: classes.campusId })
      .from(classes)
      .innerJoin(levels, eq(levels.id, classes.levelId))
      .where(and(eq(classes.tenantId, ctx.tenant.id), eq(classes.status, "active")))
      .orderBy(asc(levels.sequence), asc(classes.name));
    return rows
      .filter((r) => ctx.campusIds === null || ctx.campusIds.includes(r.campusId))
      .map(({ id, name, levelName }) => ({ id, name, levelName }));
  });
}

export interface PossibleDuplicate {
  id: string;
  name: string;
  admissionNumber: string;
  status: StudentStatus;
  dateOfBirth: string | null;
}

/**
 * Students already on record with the same first name and surname (case and spacing ignored) and, when
 * both are known, the same date of birth. Used before registering a student entered offline, where the
 * person could not see whether someone else had already added the child.
 */
export async function findPossibleDuplicates(
  database: Database,
  ctx: TenantContext,
  input: { firstName: string; lastName: string; dateOfBirth?: string | null },
): Promise<PossibleDuplicate[]> {
  assertAllowed(ctx, "students.manage");
  const norm = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();
  return withTenant(database, scope(ctx), async (tx) => {
    const rows = await tx
      .select({
        id: students.id,
        firstName: students.firstName,
        otherNames: students.otherNames,
        lastName: students.lastName,
        admissionNumber: students.admissionNumber,
        status: students.status,
        dateOfBirth: students.dateOfBirth,
      })
      .from(students)
      .where(
        and(
          eq(students.tenantId, ctx.tenant.id),
          // "\\s" in a template literal reaches PostgreSQL as the regex \s (whitespace).
          sql`lower(regexp_replace(trim(${students.firstName}), '\\s+', ' ', 'g')) = ${norm(input.firstName)}`,
          sql`lower(regexp_replace(trim(${students.lastName}), '\\s+', ' ', 'g')) = ${norm(input.lastName)}`,
          input.dateOfBirth
            ? or(isNull(students.dateOfBirth), eq(students.dateOfBirth, input.dateOfBirth))
            : undefined,
        ),
      )
      .limit(5);
    return rows.map((r) => ({
      id: r.id,
      name: fullName(r),
      admissionNumber: r.admissionNumber,
      status: r.status,
      dateOfBirth: r.dateOfBirth,
    }));
  });
}

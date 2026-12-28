import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import {
  CARD_BLOCK_REASONS,
  cardPhoto,
  cardText,
  type CardBlockReason,
  type CardPhoto,
  type CardPrintChoice,
} from "../../lib/cards";
import { ENROLLED_STATUSES, type StudentStatus } from "../../lib/students";
import { recordAudit } from "../audit/record";
import { assertAllowed } from "../authz/permissions";
import type { Database, Transaction } from "../db/client";
import { withTenant } from "../db/context";
import { classes, enrolments, storedFiles, studentCards, students, terms, users } from "../db/schema";
import { DomainError } from "../errors";
import { isDrawable } from "../files/drawable";
import { fullName, visibleClassIds } from "../students/service";
import { logoForDocuments, readBranding, type DocumentLogo } from "../tenancy/branding";
import { readPreferences } from "../tenancy/preferences";
import type { TenantContext } from "../tenancy/service";

/**
 * Student ID cards (SID). A card says who a child is and nothing else: it holds a random code, never the student's
 * id, number or details, and never money. One working card per student; a lost card is blocked once with a reason and
 * kept (database). A leaver's card stops working without anyone blocking it: `ENROLLED_STATUSES` is checked wherever
 * cards are listed, printed or used.
 */

const UUID = z.string().uuid();
const scopeOf = (ctx: TenantContext) => ({
  tenantId: ctx.tenant.id,
  userId: ctx.userId,
  supportGrantId: ctx.support?.grantId,
});
const newCode = () => randomBytes(16).toString("base64url");
const isEnrolled = (status: StudentStatus) => ENROLLED_STATUSES.includes(status);

async function currentTermId(tx: Transaction, tenantId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: terms.id })
    .from(terms)
    .where(and(eq(terms.tenantId, tenantId), eq(terms.isCurrent, true)));
  return row?.id ?? null;
}

/** The class, if this member works with it (campus scope), or "not found". */
async function assertClass(tx: Transaction, ctx: TenantContext, classId: string) {
  const [row] = UUID.safeParse(classId).success
    ? await tx
        .select({ id: classes.id, name: classes.name })
        .from(classes)
        .where(
          and(eq(classes.tenantId, ctx.tenant.id), eq(classes.id, classId), eq(classes.status, "active")),
        )
    : [];
  const visible = row ? await visibleClassIds(tx, ctx) : [];
  if (!row || (visible !== null && !visible.includes(row.id)))
    throw new DomainError("not_found", "Class not found.");
  return row;
}

/** The student, if this member works with them (campus scope, by this term's class), or "not found". */
async function assertStudent(tx: Transaction, ctx: TenantContext, studentId: string) {
  const [row] = UUID.safeParse(studentId).success
    ? await tx
        .select()
        .from(students)
        .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, studentId)))
    : [];
  const missing = () => new DomainError("not_found", "Student not found.");
  if (!row) throw missing();
  const visible = await visibleClassIds(tx, ctx);
  if (visible !== null) {
    const termId = await currentTermId(tx, ctx.tenant.id);
    const [place] = termId
      ? await tx
          .select({ classId: enrolments.classId })
          .from(enrolments)
          .where(and(eq(enrolments.studentId, row.id), eq(enrolments.termId, termId)))
      : [];
    if (!place || !visible.includes(place.classId)) throw missing();
  }
  return row;
}

/** Students at the school in a class this term, with their working card and what kind of photo they have. */
async function readClass(tx: Transaction, ctx: TenantContext, classId: string) {
  const termId = await currentTermId(tx, ctx.tenant.id);
  if (!termId) return [];
  return tx
    .select({ s: students, card: studentCards, photoMime: storedFiles.mime })
    .from(enrolments)
    .innerJoin(students, eq(students.id, enrolments.studentId))
    .leftJoin(studentCards, and(eq(studentCards.studentId, students.id), isNull(studentCards.blockedAt)))
    .leftJoin(storedFiles, and(eq(storedFiles.id, students.photoFileId), isNull(storedFiles.removedAt)))
    .where(
      and(
        eq(enrolments.tenantId, ctx.tenant.id),
        eq(enrolments.termId, termId),
        eq(enrolments.classId, classId),
        inArray(students.status, [...ENROLLED_STATUSES]),
      ),
    )
    .orderBy(asc(students.firstName), asc(students.lastName));
}

export interface ClassCard {
  studentId: string;
  name: string;
  admissionNumber: string;
  photo: CardPhoto;
  card: { id: string; issuedAt: Date; printedAt: Date | null; chipWrittenAt: Date | null } | null;
}

/** A class's students and their cards, for the ID cards page. */
export async function getClassCards(
  database: Database,
  ctx: TenantContext,
  classId: string,
): Promise<{ classId: string; className: string; students: ClassCard[] }> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const cls = await assertClass(tx, ctx, classId);
    const rows = await readClass(tx, ctx, cls.id);
    return {
      classId: cls.id,
      className: cls.name,
      students: rows.map((r) => ({
        studentId: r.s.id,
        name: fullName(r.s),
        admissionNumber: r.s.admissionNumber,
        photo: cardPhoto(r.photoMime),
        card: r.card && {
          id: r.card.id,
          issuedAt: r.card.issuedAt,
          printedAt: r.card.printedAt,
          chipWrittenAt: r.card.chipWrittenAt,
        },
      })),
    };
  });
}

/** Whether the school's phone number, printed on the back of every card, is set. */
export async function hasCardPhone(database: Database, ctx: TenantContext): Promise<boolean> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) =>
    Boolean((await readPreferences(tx, ctx.tenant.id)).contactPhone),
  );
}

/** Gives a card to each student who has none; someone doing the same at once never makes a second (database). */
async function issue(tx: Transaction, ctx: TenantContext, studentIds: string[]): Promise<number> {
  if (!studentIds.length) return 0;
  const made = await tx
    .insert(studentCards)
    .values(
      studentIds.map((studentId) => ({
        tenantId: ctx.tenant.id,
        studentId,
        code: newCode(),
        issuedByUserId: ctx.userId,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: studentCards.id });
  return made.length;
}

/** Issues a card to everyone in the class without one (SID-01); returns how many. */
export async function issueClassCards(
  database: Database,
  ctx: TenantContext,
  classId: string,
): Promise<number> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const cls = await assertClass(tx, ctx, classId);
    const without = (await readClass(tx, ctx, cls.id)).filter((r) => !r.card).map((r) => r.s.id);
    const count = await issue(tx, ctx, without);
    if (count)
      await recordAudit(tx, {
        tenantId: ctx.tenant.id,
        actorUserId: ctx.userId,
        action: "cards.issued",
        entityType: "class",
        entityId: cls.id,
        metadata: { class: cls.name, count },
      });
    return count;
  });
}

const leftSchool = () =>
  new DomainError("student_left", "This student is no longer at the school, so they cannot have a card.");

/** Issues a card to one student who has no working card. */
export async function issueStudentCard(
  database: Database,
  ctx: TenantContext,
  studentId: string,
): Promise<void> {
  assertAllowed(ctx, "cards.manage");
  await withTenant(database, scopeOf(ctx), async (tx) => {
    const student = await assertStudent(tx, ctx, studentId);
    if (!isEnrolled(student.status)) throw leftSchool();
    if (!(await issue(tx, ctx, [student.id])))
      throw new DomainError("card_exists", "This student already has a working card.");
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "cards.issued",
      entityType: "student",
      entityId: student.id,
      metadata: { count: 1 },
    });
  });
}

const blockSchema = z
  .object({
    reason: z.enum(CARD_BLOCK_REASONS, { message: "Choose why the card is blocked." }),
    note: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? null : v),
      z.string().trim().max(200, "Use 200 characters or fewer.").nullable().optional(),
    ),
    replace: z.preprocess((v) => v === "on" || v === "true" || v === true, z.boolean()),
  })
  .refine((v) => v.reason !== "other" || v.note, { message: "Say why.", path: ["note"] });

/**
 * Blocks a card for good, and issues the student a new one if asked (SID-04). Both happen together, so a student is
 * never left with two working cards, or with none after asking for a replacement.
 */
export async function blockCard(
  database: Database,
  ctx: TenantContext,
  cardId: string,
  input: unknown,
): Promise<{ replaced: boolean }> {
  assertAllowed(ctx, "cards.manage");
  const data = blockSchema.parse(input);
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const [card] = UUID.safeParse(cardId).success
      ? await tx
          .select({ studentId: studentCards.studentId })
          .from(studentCards)
          .where(and(eq(studentCards.tenantId, ctx.tenant.id), eq(studentCards.id, cardId)))
      : [];
    if (!card) throw new DomainError("not_found", "Card not found.");
    const student = await assertStudent(tx, ctx, card.studentId);
    if (data.replace && !isEnrolled(student.status)) throw leftSchool();
    const blocked = await tx
      .update(studentCards)
      .set({
        blockedAt: new Date(),
        blockedByUserId: ctx.userId,
        blockReason: data.reason,
        blockNote: data.note ?? null,
      })
      .where(and(eq(studentCards.id, cardId), isNull(studentCards.blockedAt)))
      .returning({ id: studentCards.id });
    if (!blocked.length) throw new DomainError("card_blocked", "This card is already blocked.");
    const replaced = data.replace && (await issue(tx, ctx, [student.id])) === 1;
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "card.blocked",
      entityType: "student",
      entityId: student.id,
      metadata: { reason: data.reason, replaced },
    });
    return { replaced };
  });
}

export interface StudentCard {
  id: string;
  /** working; blocked; or left: not blocked, but the student is no longer at the school. */
  state: "working" | "blocked" | "left";
  issuedAt: Date;
  issuedBy: string;
  printedAt: Date | null;
  /** Written to an NFC card, and that card locked (TAP-07). */
  chipWrittenAt: Date | null;
  chipLockedAt: Date | null;
  blockedAt: Date | null;
  blockedBy: string | null;
  blockReason: CardBlockReason | null;
  blockNote: string | null;
}

/** Every card a student has had, newest first, for the student's page. */
export async function listStudentCards(
  database: Database,
  ctx: TenantContext,
  studentId: string,
): Promise<StudentCard[]> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const student = await assertStudent(tx, ctx, studentId);
    const issuer = alias(users, "issued_by");
    const blocker = alias(users, "blocked_by");
    const rows = await tx
      .select({ c: studentCards, issuedBy: issuer.name, blockedBy: blocker.name })
      .from(studentCards)
      .innerJoin(issuer, eq(issuer.id, studentCards.issuedByUserId))
      .leftJoin(blocker, eq(blocker.id, studentCards.blockedByUserId))
      .where(and(eq(studentCards.tenantId, ctx.tenant.id), eq(studentCards.studentId, student.id)))
      .orderBy(desc(studentCards.issuedAt), desc(studentCards.blockedAt));
    return rows.map((r) => ({
      id: r.c.id,
      state: r.c.blockedAt ? "blocked" : isEnrolled(student.status) ? "working" : "left",
      issuedAt: r.c.issuedAt,
      issuedBy: r.issuedBy,
      printedAt: r.c.printedAt,
      chipWrittenAt: r.c.chipWrittenAt,
      chipLockedAt: r.c.chipLockedAt,
      blockedAt: r.c.blockedAt,
      blockedBy: r.blockedBy,
      blockReason: r.c.blockReason,
      blockNote: r.c.blockNote,
    }));
  });
}

// ——— NFC cards (TAP-07) ———

/** A working card of a student at the school, locked for a change. */
async function workingCard(tx: Transaction, ctx: TenantContext, cardId: string) {
  const [card] = UUID.safeParse(cardId).success
    ? await tx
        .select()
        .from(studentCards)
        .where(and(eq(studentCards.tenantId, ctx.tenant.id), eq(studentCards.id, cardId)))
        .for("update")
    : [];
  if (!card) throw new DomainError("not_found", "Card not found.");
  const student = await assertStudent(tx, ctx, card.studentId);
  if (!isEnrolled(student.status)) throw leftSchool();
  if (card.blockedAt)
    throw new DomainError("card_blocked", "This card is blocked. Reload the page for the new one.");
  return card;
}

/** What to write to an NFC card: the same as the QR code. Recorded, as whoever reads it could copy the card. */
export async function openCardForWriting(
  database: Database,
  ctx: TenantContext,
  cardId: string,
): Promise<string> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const card = await workingCard(tx, ctx, cardId);
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "card.opened_for_writing",
      entityType: "student",
      entityId: card.studentId,
      metadata: {},
    });
    return cardText(card.code);
  });
}

/** Records that the code was written to an NFC card and read back, or that the card was then locked for good. */
export async function recordCardWritten(
  database: Database,
  ctx: TenantContext,
  cardId: string,
  locked: boolean,
): Promise<void> {
  assertAllowed(ctx, "cards.manage");
  await withTenant(database, scopeOf(ctx), async (tx) => {
    const card = await workingCard(tx, ctx, cardId);
    if (locked && !card.chipWrittenAt)
      throw new DomainError("not_written", "Write the card before locking it.");
    const now = new Date();
    await tx
      .update(studentCards)
      // Written again: this is another NFC card, not locked yet.
      .set(
        locked
          ? { chipLockedAt: now }
          : { chipWrittenAt: now, chipWrittenByUserId: ctx.userId, chipLockedAt: null },
      )
      .where(eq(studentCards.id, card.id));
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: locked ? "card.locked" : "card.written",
      entityType: "student",
      entityId: card.studentId,
      metadata: {},
    });
  });
}

// ——— Printing (SID-02) ———

export interface PrintCard {
  name: string;
  admissionNumber: string;
  /** What the QR code holds. */
  text: string;
  photo: { data: Buffer; format: "png" | "jpg" } | null;
}

export interface CardPrint {
  /** For the file's name: the class, or the student's admission number. */
  label: string;
  school: { name: string; phone: string | null; color: string | null; logo: DocumentLogo | null };
  cards: PrintCard[];
  /** Given back to `recordPrinted` once the file is made. */
  cardIds: string[];
  subject: { type: "class" | "student"; id: string };
}

/** Everything a print file needs, for one class or one student. Only working cards of students at the school. */
export async function readCardPrint(
  database: Database,
  ctx: TenantContext,
  target: { classId: string } | { studentId: string },
  which: CardPrintChoice,
): Promise<CardPrint> {
  assertAllowed(ctx, "cards.manage");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    let label: string;
    let subject: CardPrint["subject"];
    let found: { s: typeof students.$inferSelect; card: typeof studentCards.$inferSelect | null }[];
    if ("classId" in target) {
      const cls = await assertClass(tx, ctx, target.classId);
      label = cls.name;
      subject = { type: "class", id: cls.id };
      found = await readClass(tx, ctx, cls.id);
    } else {
      const student = await assertStudent(tx, ctx, target.studentId);
      if (!isEnrolled(student.status)) throw leftSchool();
      label = student.admissionNumber;
      subject = { type: "student", id: student.id };
      const [card] = await tx
        .select()
        .from(studentCards)
        .where(and(eq(studentCards.studentId, student.id), isNull(studentCards.blockedAt)));
      found = [{ s: student, card: card ?? null }];
    }
    const chosen = found.flatMap((r) =>
      r.card && (which === "all" || !r.card.printedAt) ? [{ s: r.s, card: r.card }] : [],
    );
    if (!chosen.length)
      throw new DomainError(
        "no_cards",
        which === "new"
          ? "There are no new cards to print."
          : "There are no cards to print. Issue them first.",
      );
    const photoIds = chosen.flatMap((r) => (r.s.photoFileId ? [r.s.photoFileId] : []));
    const files = photoIds.length
      ? await tx
          .select({ id: storedFiles.id, mime: storedFiles.mime, content: storedFiles.content })
          .from(storedFiles)
          .where(
            and(
              eq(storedFiles.tenantId, ctx.tenant.id),
              eq(storedFiles.purpose, "student_photo"),
              inArray(storedFiles.id, photoIds),
              isNull(storedFiles.removedAt),
            ),
          )
      : [];
    const photos = new Map(files.map((f) => [f.id, f]));
    const prefs = await readPreferences(tx, ctx.tenant.id);
    const { brandColor } = await readBranding(tx, ctx.tenant.id);
    const logo = await logoForDocuments(tx, ctx.tenant.id);
    return {
      label,
      subject,
      school: { name: ctx.tenant.name, phone: prefs.contactPhone, color: brandColor, logo },
      cardIds: chosen.map((r) => r.card.id),
      cards: chosen.map((r) => {
        const file = r.s.photoFileId ? photos.get(r.s.photoFileId) : undefined;
        const format = file?.mime === "image/png" ? "png" : "jpg";
        return {
          name: fullName(r.s),
          admissionNumber: r.s.admissionNumber,
          text: cardText(r.card.code),
          photo:
            file && cardPhoto(file.mime) === "ready" && isDrawable(file.content, format)
              ? { data: file.content, format }
              : null,
        };
      }),
    };
  });
}

/** Records that a print file was made: when each card was first printed, and who made the file. */
export async function recordPrinted(database: Database, ctx: TenantContext, print: CardPrint): Promise<void> {
  assertAllowed(ctx, "cards.manage");
  await withTenant(database, scopeOf(ctx), async (tx) => {
    await tx
      .update(studentCards)
      .set({ printedAt: new Date() })
      .where(
        and(
          eq(studentCards.tenantId, ctx.tenant.id),
          inArray(studentCards.id, print.cardIds),
          isNull(studentCards.printedAt),
          isNull(studentCards.blockedAt),
        ),
      );
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "cards.printed",
      entityType: print.subject.type,
      entityId: print.subject.id,
      metadata: { count: print.cardIds.length },
    });
  });
}

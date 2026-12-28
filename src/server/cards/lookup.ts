import "server-only";
import { and, eq, gte, inArray, sql } from "drizzle-orm";
import { ENROLLED_STATUSES } from "../../lib/students";
import { recordAudit } from "../audit/record";
import type { Transaction } from "../db/client";
import { auditEvents, classes, enrolments, studentCards, students, terms } from "../db/schema";
import { DomainError } from "../errors";
import { fullName } from "../students/service";
import type { TenantContext } from "../tenancy/service";

/**
 * Finding a student by their card (TAP), for the parts of EduBridge that read cards. Callers check their own
 * permission: a card is not a password, so reading one shows nothing by itself. Phones send and keep only the
 * one-way hash of a card's code (`cardHash` in lib/cards), never the code.
 */

const hashed = sql<string>`encode(sha256(convert_to(${studentCards.code}, 'UTF8')), 'hex')`;

/** The hashes of each student's working card and of the cards they had before. */
export async function readCardHashes(tx: Transaction, tenantId: string, studentIds: string[]) {
  const byStudent = new Map<string, { card: string | null; blockedCards: string[] }>();
  if (!studentIds.length) return byStudent;
  const rows = await tx
    .select({ studentId: studentCards.studentId, hash: hashed, blockedAt: studentCards.blockedAt })
    .from(studentCards)
    .where(and(eq(studentCards.tenantId, tenantId), inArray(studentCards.studentId, studentIds)));
  for (const r of rows) {
    const of = byStudent.get(r.studentId) ?? { card: null, blockedCards: [] };
    if (r.blockedAt) of.blockedCards.push(r.hash);
    else of.card = r.hash;
    byStudent.set(r.studentId, of);
  }
  return byStudent;
}

/** The id of this student's card with this hash, blocked or not: the child was there, whatever the card is worth. */
export async function cardOfStudent(
  tx: Transaction,
  ctx: TenantContext,
  studentId: string,
  hash: string,
): Promise<string> {
  const [card] = await tx
    .select({ id: studentCards.id })
    .from(studentCards)
    .where(
      and(
        eq(studentCards.tenantId, ctx.tenant.id),
        eq(studentCards.studentId, studentId),
        sql`${hashed} = ${hash}`,
      ),
    );
  if (!card)
    throw new DomainError("card_not_theirs", "This is not the child's card. Mark the child by name.");
  return card.id;
}

export interface FoundCard {
  studentId: string;
  name: string;
  className: string | null;
  /** left: the student is no longer at the school. */
  state: "working" | "blocked" | "left";
}

/** Unknown cards one person may read in ten minutes; far more than a bus ever meets. */
const MAX_UNKNOWN = 30;

/** Whose card this is, or null for a card this school never issued. */
export async function findCard(tx: Transaction, ctx: TenantContext, hash: string): Promise<FoundCard | null> {
  const [unknown] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(auditEvents)
    .where(
      and(
        eq(auditEvents.tenantId, ctx.tenant.id),
        eq(auditEvents.actorUserId, ctx.userId),
        eq(auditEvents.action, "transport.card_unknown"),
        gte(auditEvents.occurredAt, sql`now() - interval '10 minutes'`),
      ),
    );
  if (unknown!.n >= MAX_UNKNOWN)
    throw new DomainError("too_many_cards", "Too many unknown cards. Mark by name, and try again later.");
  const [row] = await tx
    .select({ s: students, blockedAt: studentCards.blockedAt, className: classes.name })
    .from(studentCards)
    .innerJoin(students, eq(students.id, studentCards.studentId))
    .leftJoin(terms, and(eq(terms.tenantId, studentCards.tenantId), eq(terms.isCurrent, true)))
    .leftJoin(enrolments, and(eq(enrolments.studentId, students.id), eq(enrolments.termId, terms.id)))
    .leftJoin(classes, eq(classes.id, enrolments.classId))
    .where(and(eq(studentCards.tenantId, ctx.tenant.id), sql`${hashed} = ${hash}`));
  if (!row) {
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "transport.card_unknown",
      entityType: "tenant",
      entityId: ctx.tenant.id,
      metadata: {},
    });
    return null;
  }
  return {
    studentId: row.s.id,
    name: fullName(row.s),
    className: row.className,
    state: !ENROLLED_STATUSES.includes(row.s.status) ? "left" : row.blockedAt ? "blocked" : "working",
  };
}

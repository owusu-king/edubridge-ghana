import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { ForbiddenError } from "@/server/authz/permissions";
import {
  blockCard,
  getClassCards,
  hasCardPhone,
  issueClassCards,
  issueStudentCard,
  listStudentCards,
  readCardPrint,
  recordPrinted,
} from "@/server/cards/service";
import { withTenant } from "@/server/db/context";
import { auditEvents, studentCards } from "@/server/db/schema";
import { exportDataset } from "@/server/export/datasets";
import { setStudentPhoto } from "@/server/students/profile";
import { setStudentStatus } from "@/server/students/service";
import { saveSchoolContacts } from "@/server/tenancy/preferences";
import type { TenantContext } from "@/server/tenancy/service";
import { renderCardsPdf } from "@/web/pdf/id-cards";
import { damagedPng, png } from "../support/images";
import { conn, school, type School } from "../support/mobile-money";

afterAll(async () => {
  await conn.close();
});

const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBPVP8 "), Buffer.alloc(16)]);

const inSchool = <T>(s: School, work: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) =>
  withTenant(conn.app, { tenantId: s.tenant.id, userId: s.owner.userId }, work);
const raw = (s: School, statement: ReturnType<typeof sql>) => inSchool(s, (tx) => tx.execute(statement));
const workingCards = (s: School, studentId: string) =>
  inSchool(s, (tx) =>
    tx
      .select()
      .from(studentCards)
      .where(and(eq(studentCards.studentId, studentId), isNull(studentCards.blockedAt))),
  );
/** Refused by the database itself, whatever the service checks. */
const refused = (work: Promise<unknown>) => expect(work).rejects.toThrow();

async function setup() {
  const s = await school();
  const ama = (await s.add("Ama", s.classA)).id;
  const kofi = (await s.add("Kofi", s.classA)).id;
  const esi = (await s.add("Esi", s.classB)).id;
  return { s, ama, kofi, esi };
}

describe("student ID cards (SID)", () => {
  it("issues a class's cards once, shows who needs a photo, and prints only the new ones (SID-01, SID-02)", async () => {
    const { s, ama, kofi } = await setup();
    await setStudentPhoto(conn.app, s.owner, ama, { filename: "ama.png", bytes: png() });
    await setStudentPhoto(conn.app, s.owner, kofi, { filename: "kofi.webp", bytes: WEBP });

    expect(await issueClassCards(conn.app, s.owner, s.classA)).toBe(2);
    expect(await issueClassCards(conn.app, s.owner, s.classA)).toBe(0);
    const list = await getClassCards(conn.app, s.head, s.classA);
    expect(list.students.map((x) => [x.name, x.photo, x.card?.printedAt])).toEqual([
      ["Ama Mensah", "ready", null],
      ["Kofi Mensah", "unusable", null],
    ]);

    const print = await readCardPrint(conn.app, s.owner, { classId: s.classA }, "new");
    expect(print.cards.map((c) => [c.name, c.photo?.format])).toEqual([
      ["Ama Mensah", "png"],
      ["Kofi Mensah", undefined],
    ]);
    // Each code is its own, and gives away nothing about the student.
    expect(new Set(print.cards.map((c) => c.text)).size).toBe(2);
    for (const c of print.cards) {
      expect(c.text).toMatch(/^EB1\.[A-Za-z0-9_-]{22}$/);
      expect(c.text).not.toContain(c.admissionNumber);
    }
    await recordPrinted(conn.app, s.owner, print);
    await expect(readCardPrint(conn.app, s.owner, { classId: s.classA }, "new")).rejects.toThrow(
      "There are no new cards to print.",
    );
    expect((await readCardPrint(conn.app, s.owner, { classId: s.classA }, "all")).cards).toHaveLength(2);

    // Printing again keeps the first date.
    const [first] = await workingCards(s, ama);
    await recordPrinted(conn.app, s.owner, print);
    expect((await workingCards(s, ama))[0]!.printedAt).toEqual(first!.printedAt);
  });

  it("still makes the file when a student's photo is damaged, leaving that photo off (SID-02)", async () => {
    const { s, ama } = await setup();
    await setStudentPhoto(conn.app, s.owner, ama, { filename: "ama.png", bytes: damagedPng() });
    await issueStudentCard(conn.app, s.owner, ama);
    const print = await readCardPrint(conn.app, s.owner, { studentId: ama }, "all");
    expect(print.cards[0]!.photo).toBeNull();
    expect((await renderCardsPdf(print, "bank")).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("blocks a card once with a reason and replaces it with a new code (SID-04)", async () => {
    const { s, ama } = await setup();
    await issueStudentCard(conn.app, s.owner, ama);
    await expect(issueStudentCard(conn.app, s.owner, ama)).rejects.toThrow("already has a working card");
    const [old] = await workingCards(s, ama);

    await expect(blockCard(conn.app, s.owner, old!.id, { reason: "other" })).rejects.toThrow("Say why.");
    await expect(blockCard(conn.app, s.owner, old!.id, { reason: "eaten" })).rejects.toThrow();
    expect(await workingCards(s, ama)).toHaveLength(1);

    expect(await blockCard(conn.app, s.owner, old!.id, { reason: "lost", replace: "on" })).toEqual({
      replaced: true,
    });
    const now = await workingCards(s, ama);
    expect(now).toHaveLength(1);
    expect(now[0]!.code).not.toBe(old!.code);
    await expect(blockCard(conn.app, s.owner, old!.id, { reason: "lost" })).rejects.toThrow(
      "already blocked",
    );
    expect((await listStudentCards(conn.app, s.owner, ama)).map((c) => [c.state, c.blockReason])).toEqual([
      ["working", null],
      ["blocked", "lost"],
    ]);
    // A blocked card is never in a print file.
    const print = await readCardPrint(conn.app, s.owner, { studentId: ama }, "all");
    expect(print.cards.map((c) => c.text)).toEqual([`EB1.${now[0]!.code}`]);
  });

  it("leaves one working card when two people issue or replace at the same time (SID-04)", async () => {
    const { s, ama } = await setup();
    const issued = await Promise.allSettled([
      issueClassCards(conn.app, s.owner, s.classA),
      issueStudentCard(conn.app, s.head, ama),
      issueClassCards(conn.app, s.head, s.classA),
    ]);
    expect(issued.some((r) => r.status === "fulfilled")).toBe(true);
    const [card] = await workingCards(s, ama);
    expect(await workingCards(s, ama)).toHaveLength(1);
    const replaced = await Promise.allSettled([
      blockCard(conn.app, s.owner, card!.id, { reason: "lost", replace: "on" }),
      blockCard(conn.app, s.head, card!.id, { reason: "damaged", replace: "on" }),
    ]);
    expect(replaced.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await workingCards(s, ama)).toHaveLength(1);
    expect(await listStudentCards(conn.app, s.owner, ama)).toHaveLength(2);
  });

  it("stops a leaver's card without anyone blocking it, and gives leavers none (SID-04)", async () => {
    const { s, ama, kofi } = await setup();
    await issueStudentCard(conn.app, s.owner, ama);
    for (const id of [ama, kofi]) await setStudentStatus(conn.app, s.owner, id, "withdrawn", "Moved away");
    const [card] = await listStudentCards(conn.app, s.owner, ama);
    expect(card!.state).toBe("left");
    await expect(readCardPrint(conn.app, s.owner, { studentId: ama }, "all")).rejects.toThrow(
      "no longer at the school",
    );
    await expect(issueStudentCard(conn.app, s.owner, kofi)).rejects.toThrow("no longer at the school");
    // The card can still be blocked, but not replaced.
    await expect(blockCard(conn.app, s.owner, card!.id, { reason: "lost", replace: "on" })).rejects.toThrow(
      "no longer at the school",
    );
    await blockCard(conn.app, s.owner, card!.id, { reason: "lost" });
    expect((await listStudentCards(conn.app, s.owner, ama))[0]!.state).toBe("blocked");
  });

  it("keeps history in the database: no deleting, no unblocking, no changing a card (SID-04)", async () => {
    const { s, ama, kofi } = await setup();
    await issueClassCards(conn.app, s.owner, s.classA);
    const [card] = await workingCards(s, ama);
    await refused(raw(s, sql`delete from student_cards where id = ${card!.id}`));
    await refused(raw(s, sql`update student_cards set code = ${"A".repeat(22)} where id = ${card!.id}`));
    await refused(raw(s, sql`update student_cards set student_id = ${kofi} where id = ${card!.id}`));
    await refused(
      raw(
        s,
        sql`insert into student_cards (tenant_id, student_id, code, issued_by_user_id)
            values (${s.tenant.id}, ${ama}, ${"B".repeat(22)}, ${s.owner.userId})`,
      ),
    );
    await blockCard(conn.app, s.owner, card!.id, { reason: "stolen" });
    await refused(
      raw(
        s,
        sql`update student_cards set blocked_at = null, blocked_by_user_id = null, block_reason = null
            where id = ${card!.id}`,
      ),
    );
    await refused(raw(s, sql`update student_cards set block_reason = 'lost' where id = ${card!.id}`));
  });

  it("is for the office, at its own campuses and its own school (SID-06)", async () => {
    const { s, ama, esi } = await setup();
    const other = await setup();
    await issueStudentCard(conn.app, s.owner, ama);
    const [card] = await workingCards(s, ama);

    for (const ctx of [s.teacher, s.bursar]) {
      await expect(getClassCards(conn.app, ctx, s.classA)).rejects.toThrow(ForbiddenError);
      await expect(issueClassCards(conn.app, ctx, s.classA)).rejects.toThrow(ForbiddenError);
      await expect(blockCard(conn.app, ctx, card!.id, { reason: "lost" })).rejects.toThrow(ForbiddenError);
      await expect(readCardPrint(conn.app, ctx, { studentId: ama }, "all")).rejects.toThrow(ForbiddenError);
    }

    // An administrator limited to the East campus: its classes only.
    const east: TenantContext = { ...s.owner, roles: ["admin"], campusIds: s.eastBursar.campusIds };
    expect(await issueClassCards(conn.app, east, s.classB)).toBe(1);
    expect(await listStudentCards(conn.app, east, esi)).toHaveLength(1);
    await expect(getClassCards(conn.app, east, s.classA)).rejects.toThrow("Class not found.");
    await expect(readCardPrint(conn.app, east, { classId: s.classA }, "all")).rejects.toThrow("not found");
    await expect(readCardPrint(conn.app, east, { studentId: ama }, "all")).rejects.toThrow("not found");
    await expect(blockCard(conn.app, east, card!.id, { reason: "lost" })).rejects.toThrow("not found");

    // Another school's Proprietor reaches none of it.
    await expect(getClassCards(conn.app, other.s.owner, s.classA)).rejects.toThrow("Class not found.");
    await expect(blockCard(conn.app, other.s.owner, card!.id, { reason: "lost" })).rejects.toThrow(
      "Card not found.",
    );
    await expect(issueStudentCard(conn.app, other.s.owner, ama)).rejects.toThrow("Student not found.");
    const seen = await raw(other.s, sql`select count(*)::int as n from student_cards`);
    expect(seen.rows[0]).toEqual({ n: 0 });
  });

  it("audits and exports cards without their codes, and prints the school's phone (SID-01, SID-06)", async () => {
    const { s, ama } = await setup();
    await issueStudentCard(conn.app, s.owner, ama);
    const [card] = await workingCards(s, ama);
    expect(await hasCardPhone(conn.app, s.owner)).toBe(false);
    await saveSchoolContacts(conn.app, s.owner, {
      contactPhone: "030 212 3456",
      contactWhatsapp: "",
      contactEmail: "",
      officeHours: "",
    });
    expect(await hasCardPhone(conn.app, s.owner)).toBe(true);
    const print = await readCardPrint(conn.app, s.owner, { studentId: ama }, "all");
    expect(print.school.phone).toBe("+233302123456");
    await recordPrinted(conn.app, s.owner, print);
    await blockCard(conn.app, s.owner, card!.id, { reason: "damaged", note: "Snapped in half" });

    const events = await withTenant(conn.owner, { tenantId: s.tenant.id, userId: s.owner.userId }, (tx) =>
      tx.select().from(auditEvents).where(eq(auditEvents.entityId, ama)),
    );
    const actions = events.map((e) => e.action);
    for (const action of ["cards.issued", "cards.printed", "card.blocked"]) expect(actions).toContain(action);
    expect(JSON.stringify(events)).not.toContain(card!.code);

    const file = JSON.stringify(await exportDataset(conn.app, s.owner, "student_cards"));
    expect(file).toContain("Snapped in half");
    expect(file).toContain("Damaged");
    expect(file).not.toContain(card!.code);
  });
});

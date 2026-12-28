import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createAcademicYear, listAcademicYears } from "@/server/academics/calendar";
import { withTenant } from "@/server/db/context";
import { financePeriodLocks, payments, paymentVoids, refunds } from "@/server/db/schema";
import { listFinanceChecks, reviewFinanceCheck, termCheckedToday } from "@/server/forecasting/checks";
import { addDays } from "@/lib/attendance";
import { todayIn } from "@/lib/format";
import { conn, school } from "../support/mobile-money";

/**
 * Finance checks between terms (FCT-02a). Records are planted with fixed times in a past year, whose Term 1 ended on
 * 18 December 2025 and Term 2 began on 13 January 2026, so nothing depends on the day the tests run.
 */

afterAll(() => conn.close());

async function setUp() {
  const s = await school();
  await createAcademicYear(conn.app, s.owner, {
    name: "2025/2026",
    terms: [
      { name: "Term 1", startsOn: "2025-09-09", endsOn: "2025-12-18" },
      { name: "Term 2", startsOn: "2026-01-13", endsOn: "2026-04-01" },
    ],
  });
  const year = (await listAcademicYears(conn.app, s.owner)).find((y) => y.name === "2025/2026")!;
  const [term1, term2] = [...year.terms]
    .sort((a, b) => a.startsOn.localeCompare(b.startsOn))
    .map((t) => t.id);
  const ama = (await s.add("Ama", s.classA)).id;
  const kofi = (await s.add("Kofi", s.classB)).id;
  const plant = <T>(work: Parameters<typeof withTenant<T>>[2]) =>
    withTenant(conn.owner, { tenantId: s.tenant.id, userId: s.owner.userId }, work);
  let n = 0;
  /** A receipt recorded at a time, and voided by the Proprietor at another if given. */
  const receipt = (studentId: string, recordedAt: string, voidedAt?: string) =>
    plant(async (tx) => {
      const [p] = await tx
        .insert(payments)
        .values({
          tenantId: s.tenant.id,
          studentId,
          receiptNumber: `H-${++n}`,
          amountPesewas: 1_000,
          method: "cash",
          paidOn: recordedAt.slice(0, 10),
          idempotencyKey: randomUUID(),
          recordedByUserId: s.bursar.userId,
          recordedAt: new Date(recordedAt),
        })
        .returning({ id: payments.id });
      if (voidedAt)
        await tx.insert(paymentVoids).values({
          tenantId: s.tenant.id,
          paymentId: p!.id,
          reason: "Entered against the wrong student",
          voidedByUserId: s.owner.userId,
          voidedAt: new Date(voidedAt),
        });
    });
  const flags = async (termId: string, rule: string, as = s.owner) =>
    (await listFinanceChecks(conn.app, as, termId))!.flags.filter((f) => f.rule === rule);
  return { s, term1: term1!, term2: term2!, ama, kofi, plant, receipt, flags };
}

describe("finance checks between terms (FCT-02a)", () => {
  it("counts voids in the holiday with the term before it, and only there", async () => {
    const { s, term1, term2, ama, kofi, receipt, flags } = await setUp();
    // Two in term: not enough to flag.
    await receipt(ama, "2025-12-01T10:00:00Z", "2025-12-02T10:00:00Z");
    await receipt(ama, "2025-12-01T10:05:00Z", "2025-12-18T10:00:00Z");
    expect(await flags(term1, "many_voids")).toEqual([]);

    // A third on the last day of the holiday makes the flag, on Term 1.
    await receipt(kofi, "2025-12-22T10:00:00Z", "2026-01-12T10:00:00Z");
    expect(await flags(term1, "many_voids")).toEqual([
      expect.objectContaining({
        summary: "Proprietor voided 3 receipts in the term and the holiday after it.",
        on: "2026-01-12",
        review: null,
      }),
    ]);
    expect(await flags(term2, "many_voids")).toEqual([]);
    // East's accountant sees one of the three: their own campus's records, as in term.
    expect(await flags(term1, "many_voids", s.eastBursar)).toEqual([]);

    // The first day of Term 2 counts there, not on Term 1.
    await receipt(ama, "2026-01-13T09:00:00Z", "2026-01-13T10:00:00Z");
    const [flag] = await flags(term1, "many_voids");
    expect(flag!.links).toHaveLength(3);

    await reviewFinanceCheck(conn.app, s.bursar, {
      termId: term1,
      key: flag!.key,
      note: "Checked the three slips.",
    });
    expect((await flags(term1, "many_voids"))[0]!.review).toMatchObject({ note: "Checked the three slips." });
  });

  it("flags late receipts, large refunds and reopened periods in the holiday, each on one term", async () => {
    const { s, term1, term2, ama, plant, receipt, flags } = await setUp();
    await receipt(ama, "2025-12-27T22:15:00Z");
    await plant(async (tx) => {
      await tx.insert(refunds).values({
        tenantId: s.tenant.id,
        studentId: ama,
        amountPesewas: 150_000,
        reason: "Family moved abroad",
        requestedByUserId: s.bursar.userId,
        requestedAt: new Date("2025-12-29T10:00:00Z"),
      });
      await tx.insert(financePeriodLocks).values([
        {
          tenantId: s.tenant.id,
          lockedThrough: "2025-11-30",
          setByUserId: s.owner.userId,
          setAt: new Date("2025-12-20T10:00:00Z"),
        },
        {
          tenantId: s.tenant.id,
          lockedThrough: "2025-10-31",
          reason: "Correct a receipt date",
          setByUserId: s.owner.userId,
          setAt: new Date("2025-12-30T10:00:00Z"),
        },
      ]);
    });
    for (const [rule, on] of [
      ["out_of_hours", "2025-12-27"],
      ["large_refund", "2025-12-29"],
      ["period_reopened", "2025-12-30"],
    ] as const) {
      expect((await flags(term1, rule)).map((f) => f.on)).toEqual([on]);
      expect(await flags(term2, rule)).toEqual([]);
    }
  });

  it("checks to the day before the next term, or to today, and opens on the term that includes today", async () => {
    const { s, term1, term2 } = await setUp();
    const days = async (id: string) => (await listFinanceChecks(conn.app, s.owner, id))!.term;
    expect(await days(term1)).toMatchObject({ from: "2025-09-09", endsOn: "2025-12-18", to: "2026-01-12" });
    expect(await days(term2)).toMatchObject({ from: "2026-01-13", endsOn: "2026-04-01", to: "2026-09-07" });

    // The school's latest term is over: it is checked to today, also once a later term is set up.
    const today = todayIn(s.tenant.timezone);
    expect(await termCheckedToday(conn.app, s.owner)).toBe(s.termId);
    expect((await days(s.termId)).to).toBe(today);
    await createAcademicYear(conn.app, s.owner, {
      name: "2027/2028",
      terms: [{ name: "Term 1", startsOn: addDays(today, 10), endsOn: addDays(today, 90) }],
    });
    expect((await days(s.termId)).to).toBe(today);
    expect(await termCheckedToday(conn.app, s.owner)).toBe(s.termId);
  });
});

import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createAcademicYear, listAcademicYears, setCurrentTerm } from "@/server/academics/calendar";
import { withTenant } from "@/server/db/context";
import { enrolments } from "@/server/db/schema";
import { getBoardSummary } from "@/server/dashboard/board-summary";
import { getTermFinance } from "@/server/dashboard/finance";
import { billTerm } from "@/server/fees/ledger";
import { setOpeningBalance } from "@/server/fees/opening-balances";
import { listPaymentTotals, recordPayment, voidPayment } from "@/server/fees/payments";
import { getCollectionReport } from "@/server/fees/reports";
import { getCollectionForecast } from "@/server/forecasting/forecast";
import { getFinanceInsights, getTermPoint } from "@/server/insights/service";
import { addDays } from "@/lib/attendance";
import { todayIn } from "@/lib/format";
import { conn, school, type School } from "../support/mobile-money";

/**
 * Money paid between terms counts towards the next one (founder's decision, 2026-12-28). Term 3 ended on 24 July
 * 2026 and Term 1 began on 8 September; both are in the past, so nothing depends on the day the tests run.
 */

afterAll(() => conn.close());

const pay = (s: School, studentId: string, amount: string, paidOn: string) =>
  recordPayment(conn.app, s.bursar, {
    studentId,
    amount,
    method: "cash",
    reference: "",
    paidOn,
    idempotencyKey: randomUUID(),
  });

/** Ama (Main) and Esi (East) owe GH₵1,000 each for Term 1; Esi also owes GH₵300 from Term 3. */
async function setUp(previousTerm = true) {
  const s = await school();
  if (previousTerm)
    await createAcademicYear(conn.app, s.owner, {
      name: "2025/2026",
      terms: [{ name: "Term 3", startsOn: "2026-04-20", endsOn: "2026-07-24" }],
    });
  const term3 = (await listAcademicYears(conn.app, s.owner)).find((y) => y.name === "2025/2026")?.terms[0]!
    .id;
  const ama = (await s.add("Ama", s.classA)).id;
  const esi = (await s.add("Esi", s.classB)).id;
  await setOpeningBalance(conn.app, s.bursar, esi, { amount: "300", asOf: "2026-07-01" });
  await billTerm(conn.app, s.bursar, s.termId);
  return { s, term3: term3!, ama, esi };
}

describe("money paid between terms", () => {
  it("counts towards the next term, once, and the rate counts the arrears it paid as due", async () => {
    const { s, term3, ama, esi } = await setUp();
    await pay(s, ama, "1000", "2026-09-03"); // in full, five days before term
    await pay(s, esi, "300", "2026-07-25"); // last term's arrears, the day after it ended
    await pay(s, esi, "200", "2026-09-10");
    await pay(s, ama, "50", "2026-07-24"); // Term 3's last day: that term's
    const mistake = await pay(s, esi, "70", "2026-08-10");
    await voidPayment(conn.app, s.owner, mistake.paymentId, { reason: "Entered twice" });

    const finance = (await getTermFinance(conn.app, s.bursar, s.termId))!;
    expect(finance.period).toEqual({ from: "2026-07-25", to: "2026-12-18" });
    expect(finance.collected!.totalPesewas).toBe(150_000);
    expect(finance.earlyPesewas).toBe(130_000);
    expect(finance.weeks.reduce((sum, w) => sum + w.totalPesewas, 0)).toBe(150_000);
    // The figure still equals the payments report it links to.
    expect((await listPaymentTotals(conn.app, s.bursar, "2026-07-25", "2026-12-18")).totalPesewas).toBe(
      150_000,
    );
    // Esi's GH₵300 was due although it was paid off before the first day: 1,500 of 300 + 2,000.
    expect(finance.owedAtStartPesewas).toBe(30_000);
    expect(finance.collectionRate).toBe(65);

    const before = (await getTermFinance(conn.app, s.bursar, term3))!;
    expect(before.collected!.totalPesewas).toBe(5_000);
    expect(before.earlyPesewas).toBe(0);

    // Insights, the board summary and the forecast say the same, for the school and by campus.
    expect((await getTermPoint(conn.app, s.owner, s.termId))!.collectedPesewas).toBe(150_000);
    expect((await getTermPoint(conn.app, s.owner, term3))!.collectedPesewas).toBe(5_000);
    expect((await getFinanceInsights(conn.app, s.owner)).byLevel[0]!.collectedPesewas).toBe(150_000);
    const board = (await getBoardSummary(conn.app, s.owner, { termId: s.termId }))!;
    expect(board.money!.finance!.collected!.totalPesewas).toBe(150_000);
    expect(Object.fromEntries(board.comparison!.map((c) => [c.name, c.point!.collectedPesewas]))).toEqual({
      Main: 100_000,
      East: 50_000,
    });
    const forecast = (await getCollectionForecast(conn.app, s.owner, s.termId))!;
    expect(forecast.forecast).toMatchObject({ status: "ended", collectedPesewas: 150_000 });
    expect(forecast.early).toEqual({ from: "2026-07-25", totalPesewas: 130_000 });
    expect((await getCollectionForecast(conn.app, s.eastBursar, s.termId))!.early).toEqual({
      from: "2026-07-25",
      totalPesewas: 30_000,
    });
    const east = (await getTermFinance(conn.app, s.eastBursar, s.termId))!;
    expect([east.collected!.totalPesewas, east.earlyPesewas, east.owedAtStartPesewas]).toEqual([
      50_000, 30_000, 30_000,
    ]);
  });

  it("puts the payment in the class of the term it counts towards, in the fee report", async () => {
    const { s, term3, ama } = await setUp();
    await pay(s, ama, "400", "2026-08-20");
    // Ama was in 4B in Term 3, which is still marked current: the payment is 4A's, her class in Term 1.
    await withTenant(conn.owner, { tenantId: s.tenant.id, userId: s.owner.userId }, (tx) =>
      tx
        .insert(enrolments)
        .values({ tenantId: s.tenant.id, studentId: ama, termId: term3, classId: s.classB }),
    );
    await setCurrentTerm(conn.app, s.owner, term3);
    const report = await getCollectionReport(conn.app, s.bursar, "class", {
      from: "2026-08-01",
      to: "2026-08-31",
    });
    expect(report.groups.map((g) => [g.label, g.totalPesewas])).toEqual([["Basic 4A", 40_000]]);
  });

  it("reaches back 90 days for a school's first term, and starts with the term when nobody paid ahead", async () => {
    const { s, ama, esi } = await setUp(false);
    await pay(s, ama, "10", "2026-06-09"); // 91 days before
    expect((await getTermFinance(conn.app, s.bursar, s.termId))!.period!.from).toBe("2026-09-08");
    await pay(s, esi, "20", "2026-06-10"); // 90 days before
    const finance = (await getTermFinance(conn.app, s.bursar, s.termId))!;
    expect(finance.period!.from).toBe("2026-06-10");
    expect(finance.collected!.totalPesewas).toBe(2_000);
  });

  it("shows money paid ahead for a term that has not begun, without a rate until it is billed", async () => {
    const { s, ama } = await setUp();
    const today = todayIn(s.tenant.timezone);
    const ended = (await getTermFinance(conn.app, s.bursar, s.termId))!.collected!.totalPesewas;
    await createAcademicYear(conn.app, s.owner, {
      name: "2027/2028",
      terms: [{ name: "Term 1", startsOn: addDays(today, 10), endsOn: addDays(today, 90) }],
    });
    const next = (await listAcademicYears(conn.app, s.owner)).find((y) => y.name === "2027/2028")!.terms[0]!
      .id;
    expect((await getTermFinance(conn.app, s.bursar, next))!.period).toBeNull();
    await pay(s, ama, "250", today);
    const coming = (await getTermFinance(conn.app, s.bursar, next))!;
    expect(coming).toMatchObject({
      period: { from: today, to: today },
      earlyPesewas: 25_000,
      collectionRate: null,
    });
    expect(coming.collected!.totalPesewas).toBe(25_000);
    expect((await getTermFinance(conn.app, s.bursar, s.termId))!.collected!.totalPesewas).toBe(ended);
  });
});

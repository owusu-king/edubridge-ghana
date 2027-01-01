import { describe, expect, it } from "vitest";
import { auditLabel, auditSummary } from "@/lib/audit-labels";

describe("the audit log's words", () => {
  it("writes an entry's details in words, without internal ids or empty details", () => {
    expect(
      auditSummary({
        depositNumber: "D000044",
        amountPesewas: 251430,
        depositedOn: "2026-12-18",
        method: "bank_deposit",
        plan: "94aeec25-ab1d-4e17-9938-f44d5f6b9b26",
        note: null,
      }),
    ).toBe(
      "deposit number: D000044 · amount: GH₵2,514.30 · deposited on: 18 Dec 2026 · method: bank deposit",
    );
  });

  it("shows what a change was from and to", () => {
    expect(auditSummary({ changes: { officeHours: { from: null, to: "7:30 to 16:00" } } })).toBe(
      "office hours: none → 7:30 to 16:00",
    );
  });

  it("names payroll, leave and expense decisions", () => {
    expect(["payroll.prepared", "leave.approved", "expense.rejected"].map(auditLabel)).toEqual([
      "Payroll prepared",
      "Leave approved",
      "Expense rejected",
    ]);
  });
});

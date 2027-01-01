import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import {
  ApprovalLimitDialog,
  DecideExpense,
  ExpenseDialog,
  ReasonMenu,
} from "@/components/finance/finance-forms";
import { getCurrentTerm } from "@/server/academics/calendar";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import {
  getExpenseApprovalAmount,
  listExpenses,
  listFinanceAccounts,
  type ExpenseRow,
} from "@/server/finance/service";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { minorToInput, moneyFormatter } from "@/lib/money";
import { EXPENSE_METHOD_LABELS } from "@/lib/school-finance";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  decideExpenseAction,
  recordExpenseAction,
  setApprovalAmountAction,
  voidExpenseAction,
} from "../actions";

export const metadata: Metadata = { title: "Finances · Expenses" };

const STATUS: Record<
  ExpenseRow["status"],
  { label: string; tone: "positive" | "caution" | "critical" | "neutral" }
> = {
  pending: { label: "Waiting for approval", tone: "caution" },
  approved: { label: "Approved", tone: "positive" },
  rejected: { label: "Rejected", tone: "critical" },
  voided: { label: "Voided", tone: "neutral" },
};

/** What the school spends: recorded by finance staff, approved by the Proprietor at or above the school's amount. */
export default async function ExpensesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "finance.view")) notFound();
  const slug = ctx.tenant.slug;
  const currency = ctx.tenant.currencyCode;
  const show = moneyFormatter(currency);
  const today = todayIn(ctx.tenant.timezone);
  const term = await getCurrentTerm(db(), ctx);
  const from = term?.startsOn ?? `${today.slice(0, 4)}-01-01`;
  const [rows, accounts, threshold] = await Promise.all([
    listExpenses(db(), ctx, { from, to: today }),
    listFinanceAccounts(db(), ctx),
    getExpenseApprovalAmount(db(), ctx),
  ]);
  const open = accounts.filter((a) => a.status === "active");
  const canRecord = allowed(ctx, "expenses.record");
  const canApprove = allowed(ctx, "expenses.approve");
  const approvalNote =
    threshold === 0
      ? "Every expense needs the Proprietor's approval."
      : `${show(threshold)} or more needs the Proprietor's approval.`;

  return (
    <div className="space-y-6">
      <Section
        title="Expenses"
        description={`Since ${formatCalendarDate(from)}. ${approvalNote}`}
        aside={
          <div className="flex flex-wrap gap-2">
            {canApprove && (
              <ApprovalLimitDialog
                action={setApprovalAmountAction.bind(null, slug)}
                currency={currency}
                value={minorToInput(threshold, currency)}
              />
            )}
            {canRecord && open.length > 0 && (
              <ExpenseDialog
                action={recordExpenseAction.bind(null, slug)}
                currency={currency}
                accounts={open.map((a) => ({ value: a.id, label: a.name }))}
                today={today}
                approvalNote={canApprove ? "Yours count at once." : approvalNote}
              />
            )}
          </div>
        }
      >
        {open.length === 0 ? (
          <p className="text-base text-ink-2">
            Add bank accounts and the cash box under{" "}
            <Link
              href={schoolPath(slug, "finance/accounts") as Route}
              className="text-accent hover:underline"
            >
              Accounts
            </Link>{" "}
            first.
          </p>
        ) : rows.length === 0 ? (
          <p className="text-base text-ink-2">None since {formatCalendarDate(from)}.</p>
        ) : (
          <TableFrame>
            <Table>
              <THead>
                <tr>
                  <TH>Expense</TH>
                  <TH className="hidden md:table-cell">Category</TH>
                  <TH className="hidden lg:table-cell">From</TH>
                  <TH numeric className="hidden sm:table-cell">
                    Amount
                  </TH>
                  <TH className="hidden sm:table-cell">Status</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((e) => (
                  <TR key={e.id}>
                    <TD className="lg:min-w-60">
                      <span className="text-ink">{e.payee}</span>
                      {/* On a phone the amount and status stand here, where the row's buttons never cover them. */}
                      <span className="flex flex-wrap gap-x-3 sm:hidden">
                        <span className="font-medium text-ink tabular-nums">{show(e.amountPesewas)}</span>
                        <StatusText tone={STATUS[e.status].tone}>{STATUS[e.status].label}</StatusText>
                      </span>
                      <span className="block text-sm text-ink-3">
                        {e.expenseNumber} ·{" "}
                        <span className="whitespace-nowrap">{formatCalendarDate(e.spentOn)}</span>
                      </span>
                      {e.description && <span className="block text-sm text-ink-3">{e.description}</span>}
                    </TD>
                    <TD className="hidden md:table-cell">{e.category}</TD>
                    <TD className="hidden lg:table-cell">
                      {e.accountName}
                      <span className="block text-sm text-ink-3">
                        {EXPENSE_METHOD_LABELS[e.method]}
                        {e.reference ? ` · ${e.reference}` : ""}
                      </span>
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {show(e.amountPesewas)}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <StatusText tone={STATUS[e.status].tone}>{STATUS[e.status].label}</StatusText>
                      {/* An approved expense needs no more; the others say why, or who is asking. */}
                      {e.status !== "approved" && (
                        <span className="block text-sm text-ink-3">
                          {e.status === "voided"
                            ? e.voidReason
                            : e.status === "rejected"
                              ? e.decisionNote
                              : e.recordedBy && `By ${e.recordedBy}`}
                        </span>
                      )}
                    </TD>
                    <TD className="text-right">
                      {canApprove && e.status === "pending" && (
                        <DecideExpense
                          number={e.expenseNumber}
                          approve={decideExpenseAction.bind(null, slug, e.id, true)}
                          reject={decideExpenseAction.bind(null, slug, e.id, false)}
                        />
                      )}
                      {canApprove && e.status === "approved" && (
                        <ReasonMenu
                          action={voidExpenseAction.bind(null, slug, e.id)}
                          menuLabel={`More actions for expense ${e.expenseNumber}`}
                          item="Void"
                          title={`Void expense ${e.expenseNumber}?`}
                          description="It no longer counts. The record and your reason are kept."
                          submitLabel="Void expense"
                        />
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </Section>
    </div>
  );
}

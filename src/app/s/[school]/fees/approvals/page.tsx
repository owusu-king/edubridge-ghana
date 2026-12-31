import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { PageBar, Section } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton, DiscountApprovalForm, RefundActions } from "@/components/fees/finance-forms";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { formatPercent, listPendingConcessions } from "@/server/fees/concessions";
import { listRefunds, type RefundRow } from "@/server/fees/refunds";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import { formatCalendarDate, formatDate, todayIn } from "@/lib/format";
import { minorToInput, moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  approveConcessionAction,
  cancelRefundAction,
  decideRefundAction,
  payRefundAction,
  saveDiscountApprovalAction,
} from "../finance-actions";

export const metadata: Metadata = { title: "Fees · Refunds and approvals" };

const STATUS: Record<
  RefundRow["status"],
  { label: string; tone: "positive" | "caution" | "critical" | "neutral" }
> = {
  requested: { label: "Waiting for approval", tone: "caution" },
  approved: { label: "Approved: to pay out", tone: "caution" },
  rejected: { label: "Rejected", tone: "critical" },
  paid: { label: "Paid", tone: "positive" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

/** Refunds (FIN-10) and discounts waiting for the Proprietor (FIN-05). */
export default async function ApprovalsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const view = search.view === "discounts" ? "discounts" : "refunds";
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "fees.view")) notFound();
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  const slug = ctx.tenant.slug;
  const [pending, refundRows, prefs] = await Promise.all([
    listPendingConcessions(db(), ctx),
    listRefunds(db(), ctx),
    getSchoolPreferences(db(), ctx),
  ]);
  const canRefund = allowed(ctx, "fees.refund");
  const canApprove = allowed(ctx, "fees.approve_discounts");
  const today = todayIn(ctx.tenant.timezone);
  const student = (id: string, name: string) => (
    <Link
      href={schoolPath(slug, `students/${id}?view=fees`) as Route}
      className="text-accent hover:underline"
    >
      {name}
    </Link>
  );

  const waiting = refundRows.filter((r) => r.status === "requested" || r.status === "approved").length;
  const path = schoolPath(slug, "fees/approvals");

  return (
    <div className="space-y-6">
      <PageBar>
        <Views
          label="Approvals shown"
          current={view}
          views={[
            { id: "refunds", label: "Refunds", href: path, count: waiting || undefined },
            {
              id: "discounts",
              label: "Discounts",
              href: `${path}?view=discounts`,
              count: pending.length || undefined,
            },
          ]}
        />
      </PageBar>
      {view === "refunds" && (
        <Section
          title="Refunds"
          description="Request a refund from the student's page. With more than one finance user, someone else approves it before payout."
        >
          {refundRows.length === 0 ? (
            <p className="text-base text-ink-2">No refunds yet.</p>
          ) : (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Student</TH>
                    <TH numeric className="hidden sm:table-cell">
                      Amount
                    </TH>
                    <TH className="hidden lg:table-cell">Reason</TH>
                    <TH className="hidden sm:table-cell">Status</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {refundRows.map((r) => (
                    <TR key={r.id}>
                      <TD className="text-ink">
                        {student(r.studentId, r.studentName)}
                        {/* On a phone the amount and status, and below a laptop the reason, sit under the name. */}
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 sm:hidden">
                          <span className="tabular-nums">{showMoney(r.amountPesewas)}</span>
                          <StatusText tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusText>
                        </span>
                        <span className="block text-sm text-ink-2 lg:hidden">{r.reason}</span>
                        <span className="block text-sm text-ink-3">
                          Requested by {r.requestedBy}, {formatDate(r.requestedAt, ctx.tenant.timezone)}
                        </span>
                      </TD>
                      <TD numeric className="hidden whitespace-nowrap sm:table-cell">
                        {showMoney(r.amountPesewas)}
                      </TD>
                      <TD className="hidden lg:table-cell">{r.reason}</TD>
                      <TD className="hidden sm:table-cell">
                        <StatusText tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusText>
                        {r.refundNumber && (
                          <span className="block text-sm text-ink-3">
                            {r.refundNumber}
                            {r.paidOn && `, ${formatCalendarDate(r.paidOn)}`}
                          </span>
                        )}
                      </TD>
                      <TD className="w-px align-top whitespace-nowrap">
                        {canRefund && (r.status === "requested" || r.status === "approved") && (
                          <RefundActions
                            studentName={r.studentName}
                            decide={
                              r.status === "requested"
                                ? {
                                    approve: decideRefundAction.bind(null, slug, r.id, true),
                                    reject: decideRefundAction.bind(null, slug, r.id, false),
                                  }
                                : undefined
                            }
                            pay={
                              r.status === "approved"
                                ? { action: payRefundAction.bind(null, slug, r.id), today }
                                : undefined
                            }
                            cancel={cancelRefundAction.bind(null, slug, r.id)}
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
      )}

      {view === "discounts" && (
        <Section
          title="Discounts waiting for approval"
          description="Not billed until the Proprietor approves."
        >
          {pending.length === 0 ? (
            <p className="text-base text-ink-2">None waiting.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {pending.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="text-base text-ink">
                    {student(c.studentId, c.studentName)}: {c.label},{" "}
                    {c.percentBasisPoints !== null
                      ? formatPercent(c.percentBasisPoints)
                      : showMoney(c.amountPesewas ?? 0)}
                    <span className="block text-sm text-ink-3">Added by {c.requestedBy ?? "someone"}</span>
                  </span>
                  {canApprove && (
                    <ActionButton
                      action={approveConcessionAction.bind(null, slug, c.id)}
                      label="Approve"
                      ariaLabel={`Approve the discount for ${c.studentName}`}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {view === "discounts" && canApprove && (
        <Section
          title="When discounts need approval"
          description="Accountants' discounts above these limits wait for you."
        >
          <DiscountApprovalForm
            action={saveDiscountApprovalAction.bind(null, slug)}
            percent={
              prefs.discountApprovalBasisPoints === null
                ? ""
                : String(prefs.discountApprovalBasisPoints / 100)
            }
            amount={
              prefs.discountApprovalPesewas === null
                ? ""
                : minorToInput(prefs.discountApprovalPesewas, ctx.tenant.currencyCode)
            }
          />
        </Section>
      )}
    </div>
  );
}

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/action-forms";
import { Figures } from "@/components/overview/figures";
import { buttonStyles } from "@/components/ui/button";
import { Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { DomainError } from "@/server/errors";
import { getPayrollRun } from "@/server/payroll/service";
import { formatDateTime } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { PAYROLL_STATUS_LABELS } from "@/lib/payroll";
import { monthLabel } from "@/lib/plan";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { approvePayrollAction, cancelPayrollAction, recalculatePayrollAction } from "../actions";

export const metadata: Metadata = { title: "Payroll month" };

export default async function PayrollRunPage({
  params,
}: {
  params: Promise<{ school: string; runId: string }>;
}) {
  const { school, runId } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "payroll.view")) notFound();
  let run;
  try {
    run = await getPayrollRun(db(), ctx, runId);
  } catch (error) {
    if (error instanceof DomainError) notFound();
    throw error;
  }
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  const money = moneyFormatter(run.currencyCode);
  const draft = run.status === "draft";
  const base = schoolPath(slug, "payroll");
  const negative = run.lines.filter((l) => l.net < 0);
  const canManage = draft && allowed(ctx, "payroll.manage");
  const csv = `${base}/${run.id}/export`;
  const recalculate = recalculatePayrollAction.bind(null, slug, run.month);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link href={base} className="text-sm font-medium text-accent hover:underline">
            All months
          </Link>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <h2 className="text-xl font-semibold text-ink">{monthLabel(run.month)}</h2>
            <StatusText tone={draft ? "caution" : "positive"}>{PAYROLL_STATUS_LABELS[run.status]}</StatusText>
          </div>
          <p className="mt-0.5 text-sm text-ink-3">
            Prepared by {run.preparedBy}, {formatDateTime(run.preparedAt, tz)}
            {run.approvedAt &&
              `. Approved by ${run.approvedBy ?? "Unknown"}, ${formatDateTime(run.approvedAt, tz)}`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {draft && allowed(ctx, "payroll.approve") && (
            <ActionButton
              action={approvePayrollAction.bind(null, slug, run.id)}
              label="Approve"
              variant="primary"
              size="md"
            />
          )}
          {canManage ? (
            <RowActionMenu
              size="md"
              label="More actions for this month"
              items={[
                { label: "Recalculate", action: recalculate },
                { label: "Download CSV", download: csv },
                {
                  label: "Cancel draft",
                  danger: true,
                  action: cancelPayrollAction.bind(null, slug, run.id),
                },
              ]}
            />
          ) : (
            <a href={csv} className={buttonStyles("secondary")}>
              Download CSV
            </a>
          )}
        </div>
      </div>

      {draft && run.stale && (
        <Alert tone="info">
          <div className="flex flex-wrap items-center justify-between gap-3">
            Salaries or adjustments changed. Recalculate before approving.
            {canManage && <ActionButton action={recalculate} label="Recalculate" />}
          </div>
        </Alert>
      )}
      {draft && run.withoutSalary.length > 0 && (
        <Alert tone="info">
          No salary for {monthLabel(run.month)}, so not included: {run.withoutSalary.join(", ")}.
        </Alert>
      )}
      {negative.length > 0 && (
        <Alert tone="critical">
          Net pay is below zero for {negative.map((l) => l.staffName).join(", ")}. Correct their deductions or
          adjustments before approving.
        </Alert>
      )}

      <Figures
        items={[
          { label: "Gross pay", value: money(run.totals.gross) },
          { label: "Deductions", value: money(run.totals.deductions) },
          { label: "Net pay", value: money(run.totals.net) },
          { label: "Employer contributions", value: money(run.totals.employer) },
        ]}
      />

      <Section title={`${run.totals.people} ${run.totals.people === 1 ? "person" : "people"}`}>
        {run.lines.length === 0 ? (
          <p className="text-base text-ink-3">No one on this payroll. Set salaries, then recalculate.</p>
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Payroll for {monthLabel(run.month)}</caption>
              <THead>
                <tr>
                  <TH>Name</TH>
                  <TH numeric className="hidden sm:table-cell">
                    Gross
                  </TH>
                  <TH numeric className="hidden sm:table-cell">
                    Deductions
                  </TH>
                  <TH numeric>Net pay</TH>
                  <TH>
                    <span className="sr-only">Payslip</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {run.lines.map((l) => (
                  <TR key={l.id}>
                    <TD>
                      <Link
                        href={`${base}/people/${l.staffId}` as Route}
                        className="font-medium text-ink hover:underline"
                      >
                        {l.staffName}
                      </Link>
                      <span className="block text-sm text-ink-3">
                        {[l.staffNumber, l.position].filter(Boolean).join(" · ")}
                      </span>
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {money(l.gross)}
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {money(l.deductions)}
                    </TD>
                    <TD numeric className={l.net < 0 ? "text-critical" : undefined}>
                      {money(l.net)}
                    </TD>
                    <TD className="text-right">
                      <a
                        href={`${base}/payslips/${l.id}`}
                        className="text-sm font-medium text-accent hover:underline"
                        aria-label={`Payslip for ${l.staffName}`}
                      >
                        Payslip
                      </a>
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

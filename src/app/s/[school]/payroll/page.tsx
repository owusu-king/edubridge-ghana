import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listMyPayslips, listPayrollRuns } from "@/server/payroll/service";
import { todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { PAYROLL_STATUS_LABELS } from "@/lib/payroll";
import { monthLabel } from "@/lib/plan";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { preparePayrollAction } from "./actions";
import { PrepareDialog } from "./payroll-controls";

export const metadata: Metadata = { title: "Payroll" };

/** Each month's payroll (PRL-02), and the signed-in member's own payslips (PRL-03). */
export default async function PayrollPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  const staffView = allowed(ctx, "payroll.view");
  if (!staffView && !allowed(ctx, "payroll.own")) notFound();
  const slug = ctx.tenant.slug;
  const money = moneyFormatter(ctx.tenant.currencyCode);
  const mine = allowed(ctx, "payroll.own") ? await listMyPayslips(db(), ctx) : null;
  // Finance staff who are paid here too have both views; everyone else has their own payslips only.
  const both = staffView && !!mine?.payslips.length;
  const own = !staffView || (both && search.view === "mine");
  const runs = own ? null : await listPayrollRuns(db(), ctx);
  const path = schoolPath(slug, "payroll");
  const slipHref = (id: string) => `${schoolPath(slug, "payroll/payslips")}/${id}`;

  return (
    <div className="space-y-6">
      {both && (
        <PageBar>
          <Views
            label="Payroll"
            current={own ? "mine" : "months"}
            views={[
              { id: "months", label: "Months", href: path },
              { id: "mine", label: "Your payslips", href: `${path}?view=mine` },
            ]}
          />
        </PageBar>
      )}
      {runs && (
        <Section
          title="Months"
          description="Approved months never change; adjust a later month."
          aside={
            allowed(ctx, "payroll.manage") &&
            ctx.campusIds === null && (
              <PrepareDialog
                action={preparePayrollAction.bind(null, slug)}
                month={todayIn(ctx.tenant.timezone).slice(0, 7)}
              />
            )
          }
        >
          {runs.length === 0 ? (
            <EmptyState
              icon={<Banknote />}
              title="No payroll yet"
              description="Set components and salaries first."
            />
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Payroll by month</caption>
                <THead>
                  <tr>
                    <TH>Month</TH>
                    <TH>Status</TH>
                    <TH numeric className="hidden sm:table-cell">
                      People
                    </TH>
                    <TH numeric className="hidden sm:table-cell">
                      Gross
                    </TH>
                    <TH numeric>Net pay</TH>
                    <TH numeric className="hidden md:table-cell">
                      Employer
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {runs.map((r) => (
                    <TR key={r.id}>
                      <TD>
                        <Link
                          href={`${schoolPath(slug, "payroll")}/${r.id}` as Route}
                          className="font-medium text-ink hover:underline"
                        >
                          {monthLabel(r.month)}
                        </Link>
                      </TD>
                      <TD>
                        <StatusText tone={r.status === "approved" ? "positive" : "caution"}>
                          {PAYROLL_STATUS_LABELS[r.status]}
                        </StatusText>
                      </TD>
                      <TD numeric className="hidden sm:table-cell">
                        {r.totals.people}
                      </TD>
                      <TD numeric className="hidden sm:table-cell">
                        {money(r.totals.gross)}
                      </TD>
                      <TD numeric>{money(r.totals.net)}</TD>
                      <TD numeric className="hidden md:table-cell">
                        {money(r.totals.employer)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {own && mine && (
        <Section title="Your payslips">
          {!mine.hasStaffRecord ? (
            <p className="text-base text-ink-3">
              You have no staff record at {ctx.tenant.name}. Ask the office to add and link one.
            </p>
          ) : mine.payslips.length === 0 ? (
            <p className="text-base text-ink-3">No approved payslips yet.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {mine.payslips.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 py-3">
                  <span>
                    <span className="block text-base text-ink">{monthLabel(p.month)}</span>
                    <span className="text-sm text-ink-3">Net pay {money(p.net)}</span>
                  </span>
                  <a href={slipHref(p.id)} className="text-sm font-medium text-accent hover:underline">
                    Payslip (PDF)
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}

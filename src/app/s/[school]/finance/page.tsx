import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Figures } from "@/components/overview/figures";
import { FilterDate, FilterForm } from "@/components/ui/filters";
import { PageBar, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getCurrentTerm } from "@/server/academics/calendar";
import { db } from "@/server/db/client";
import { METHOD_LABELS, type PaymentMethod } from "@/server/fees/payments";
import { getIncomeAndSpending } from "@/server/finance/service";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Finances · Income and spending" };

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

/**
 * Money in against money out for a period (the current term by default): receipts that stand, less refunds paid out,
 * against approved expenses, month by month. A cash view for the Proprietor, not accounts drawn up by an accountant.
 */
export default async function IncomeAndSpendingPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "finance.view")) notFound();
  const slug = ctx.tenant.slug;
  const show = moneyFormatter(ctx.tenant.currencyCode);
  const today = todayIn(ctx.tenant.timezone);
  const term = await getCurrentTerm(db(), ctx);
  const from =
    search.from && DATE.test(search.from) ? search.from : (term?.startsOn ?? `${today.slice(0, 4)}-01-01`);
  const toDefault = term && term.endsOn < today ? term.endsOn : today;
  const to = search.to && DATE.test(search.to) ? search.to : toDefault;
  const report = await getIncomeAndSpending(db(), ctx, { from: from <= to ? from : to, to });
  const t = report.totals;

  return (
    <div className="space-y-6">
      <PageBar>
        <FilterForm action={schoolPath(slug, "finance")} label="Choose period">
          <FilterDate name="from" label="From" showLabel value={report.from} />
          <FilterDate name="to" label="To" showLabel value={report.to} />
        </FilterForm>
      </PageBar>

      <Section
        title={`${formatCalendarDate(report.from)} to ${formatCalendarDate(report.to)}`}
        description="Receipts less refunds, against approved expenses."
      >
        <Figures
          items={[
            { label: "Money in", value: show(t.incomePesewas) },
            { label: "Refunds paid", value: show(t.refundsPesewas) },
            { label: "Spent", value: show(t.spendingPesewas) },
            {
              label: "Net",
              // Red only when more went out than came in.
              value: (
                <span className={t.netPesewas < 0 ? "text-critical" : undefined}>{show(t.netPesewas)}</span>
              ),
            },
          ]}
        />
        {(report.undepositedPesewas > 0 || report.pending.count > 0) && (
          <ul className="space-y-1 text-base text-ink-2">
            {report.undepositedPesewas > 0 && (
              <li>
                Not yet banked:{" "}
                <Link
                  href={schoolPath(slug, "finance/deposits") as Route}
                  className="font-medium text-accent hover:underline"
                >
                  {show(report.undepositedPesewas)}
                </Link>
              </li>
            )}
            {report.pending.count > 0 && (
              <li>
                {report.pending.count} expense{report.pending.count === 1 ? "" : "s"} for{" "}
                {show(report.pending.amountPesewas)} awaiting approval, not counted:{" "}
                <Link
                  href={schoolPath(slug, "finance/expenses") as Route}
                  className="font-medium text-accent hover:underline"
                >
                  Expenses
                </Link>
              </li>
            )}
          </ul>
        )}
      </Section>

      <Section title="By month">
        {report.months.length === 0 ? (
          <p className="text-base text-ink-2">No money in or out.</p>
        ) : (
          <TableFrame>
            <Table>
              <THead>
                <tr>
                  <TH>Month</TH>
                  <TH numeric>Money in</TH>
                  <TH numeric>Refunds</TH>
                  <TH numeric>Spent</TH>
                  <TH numeric>Net</TH>
                </tr>
              </THead>
              <TBody>
                {report.months.map((m) => {
                  const net = m.incomePesewas - m.refundsPesewas - m.spendingPesewas;
                  return (
                    <TR key={m.month}>
                      <TD>{monthName(m.month)}</TD>
                      <TD numeric>{show(m.incomePesewas)}</TD>
                      <TD numeric>{show(m.refundsPesewas)}</TD>
                      <TD numeric>{show(m.spendingPesewas)}</TD>
                      <TD numeric className={net < 0 ? "text-critical" : undefined}>
                        {show(net)}
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section title="Money in by method">
          {report.incomeByMethod.length === 0 ? (
            <p className="text-base text-ink-2">No receipts.</p>
          ) : (
            <TableFrame>
              <Table>
                <TBody>
                  {report.incomeByMethod.map((r) => (
                    <TR key={r.method}>
                      <TD>{METHOD_LABELS[r.method as PaymentMethod] ?? r.method}</TD>
                      <TD numeric>{show(r.amountPesewas)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
        <Section title="Spending by category">
          {report.spendingByCategory.length === 0 ? (
            <p className="text-base text-ink-2">
              No approved expenses.{" "}
              <Link
                href={schoolPath(slug, "finance/expenses") as Route}
                className="text-accent hover:underline"
              >
                Record one
              </Link>
              .
            </p>
          ) : (
            <TableFrame>
              <Table>
                <TBody>
                  {report.spendingByCategory.map((r) => (
                    <TR key={r.category}>
                      <TD>{r.category}</TD>
                      <TD numeric>{show(r.amountPesewas)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      </div>
    </div>
  );
}

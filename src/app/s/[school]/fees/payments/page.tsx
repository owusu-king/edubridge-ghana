import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Banknote } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { FilterDate, FilterForm } from "@/components/ui/filters";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listPaymentsOn, listPaymentTotals, METHOD_LABELS, type PaymentTotals } from "@/server/fees/payments";
import { DomainError } from "@/server/errors";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import type { TenantContext } from "@/server/tenancy/service";
import { Alert } from "@/components/ui/alert";
import { weekStart } from "@/lib/dashboard";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Fees · Payments" };

export default async function PaymentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ date?: string; from?: string; to?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "fees.view")) notFound();
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  const slug = ctx.tenant.slug;
  const today = todayIn(ctx.tenant.timezone);
  const path = schoolPath(slug, "fees/payments");
  const views = (current: "day" | "period") => (
    <Views
      label="Payments shown"
      current={current}
      views={[
        { id: "day", label: "Day", href: path },
        { id: "period", label: "Period", href: `${path}?from=${weekStart(today)}&to=${today}` },
      ]}
    />
  );
  // Offered only where the Proprietor allows it (Settings, Security).
  const offline =
    allowed(ctx, "payments.record") && (await getSchoolPreferences(db(), ctx)).offlineReceiptsEnabled;
  const actions = offline && (
    <Link href={schoolPath(slug, "fees/offline-payments")} className={buttonStyles("secondary")}>
      Take payments offline
    </Link>
  );
  if (search.from || search.to) {
    // A link may name a week that is not over yet: its own end stays allowed, or the browser would refuse the form.
    const last = search.to && search.to > today ? search.to : today;
    return (
      <div className="space-y-6">
        <PageBar actions={actions}>
          {views("period")}
          <FilterForm action={path} label="Choose period">
            <FilterDate
              name="from"
              label="From"
              showLabel
              value={search.from ?? weekStart(today)}
              max={last}
            />
            <FilterDate name="to" label="To" showLabel value={search.to ?? today} max={last} />
          </FilterForm>
        </PageBar>
        <PeriodView ctx={ctx} from={search.from ?? ""} to={search.to ?? ""} today={today} />
      </div>
    );
  }
  const day = await listPaymentsOn(db(), ctx, search.date ?? today);
  const label = day.date === today ? "today" : formatCalendarDate(day.date);

  return (
    <div className="space-y-6">
      <PageBar actions={actions}>
        {views("day")}
        <FilterForm action={path} label="Choose day">
          <FilterDate name="date" label="Day" value={day.date} max={today} />
        </FilterForm>
      </PageBar>

      {day.payments.length === 0 ? (
        <EmptyState
          icon={<Banknote />}
          title={`No payments ${day.date === today ? "today" : `on ${label}`}`}
          description="Record payments from a student's page."
        />
      ) : (
        <Section title={`Received ${label}: ${showMoney(day.totalPesewas)}`}>
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-base text-ink-2">
            {day.byMethod.map((m) => (
              <li key={m.method}>
                {METHOD_LABELS[m.method]}:{" "}
                <span className="text-ink tabular-nums">{showMoney(m.totalPesewas)}</span> ({m.count})
              </li>
            ))}
          </ul>

          <TableFrame>
            <Table>
              <caption className="sr-only">Payments received {label}</caption>
              <THead>
                <tr>
                  <TH>Receipt</TH>
                  <TH>Student</TH>
                  <TH className="hidden sm:table-cell">Method</TH>
                  <TH className="text-right">Amount</TH>
                </tr>
              </THead>
              <TBody>
                {day.payments.map((p) => (
                  <TR key={p.id}>
                    <TD className="whitespace-nowrap">
                      <Link
                        href={schoolPath(slug, `fees/receipts/${p.id}`)}
                        className="font-mono text-sm text-accent hover:underline"
                      >
                        {p.receiptNumber}
                      </Link>
                      {p.voided && <span className="block text-sm text-critical">Voided</span>}
                    </TD>
                    <TD>
                      <Link
                        href={schoolPath(slug, `students/${p.studentId}?view=fees`)}
                        className="text-ink hover:underline"
                      >
                        {p.studentName}
                      </Link>
                      <span className="block text-sm text-ink-3 sm:hidden">{METHOD_LABELS[p.method]}</span>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {METHOD_LABELS[p.method]}
                      {p.reference && <span className="block text-sm text-ink-3">{p.reference}</span>}
                    </TD>
                    <TD
                      className={`text-right whitespace-nowrap tabular-nums ${p.voided ? "text-ink-3 line-through" : ""}`}
                    >
                      {showMoney(p.amountPesewas)}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        </Section>
      )}
    </div>
  );
}

/** Totals per day and per method over a period (the figures behind "collected" on the overview). */
async function PeriodView({
  ctx,
  from,
  to,
  today,
}: {
  ctx: TenantContext;
  from: string;
  to: string;
  today: string;
}) {
  const slug = ctx.tenant.slug;
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  let totals: PaymentTotals;
  try {
    totals = await listPaymentTotals(db(), ctx, from, to);
  } catch (error) {
    if (error instanceof DomainError) return <Alert tone="critical">{error.message}</Alert>;
    throw error;
  }
  const label = `${formatCalendarDate(totals.from)} to ${formatCalendarDate(totals.to)}`;
  if (totals.count === 0)
    return (
      <EmptyState icon={<Banknote />} title="No payments" description={`Nothing received from ${label}.`} />
    );
  return (
    <Section title={`Received ${label}: ${showMoney(totals.totalPesewas)}`}>
      <ul className="flex flex-wrap gap-x-6 gap-y-1 text-base text-ink-2">
        {totals.byMethod.map((m) => (
          <li key={m.method}>
            {METHOD_LABELS[m.method]}:{" "}
            <span className="text-ink tabular-nums">{showMoney(m.totalPesewas)}</span> ({m.count})
          </li>
        ))}
      </ul>
      <p className="text-sm text-ink-3">Without voided receipts.</p>

      <TableFrame>
        <Table>
          <caption className="sr-only">Payments received each day, {label}</caption>
          <THead>
            <tr>
              <TH>Day</TH>
              <TH className="text-right">Payments</TH>
              <TH className="text-right">Amount</TH>
            </tr>
          </THead>
          <TBody>
            {totals.days.map((d) => (
              <TR key={d.date}>
                <TD>
                  <Link
                    href={`${schoolPath(slug, "fees/payments")}?date=${d.date}` as Route}
                    className="text-ink hover:text-accent hover:underline"
                  >
                    {formatCalendarDate(d.date)}
                    {d.date === today ? " (today)" : ""}
                  </Link>
                </TD>
                <TD className="text-right tabular-nums">{d.count}</TD>
                <TD className="text-right tabular-nums">{showMoney(d.totalPesewas)}</TD>
              </TR>
            ))}
          </TBody>
        </Table>
      </TableFrame>
    </Section>
  );
}

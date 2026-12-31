import type { Metadata, Route } from "next";
import Link from "next/link";
import { SubscriptionBadge } from "@/components/billing/billing-views";
import { Badge } from "@/components/ui/badge";
import { Figures } from "@/components/overview/figures";
import { FilterDate, FilterForm } from "@/components/ui/filters";
import { PageHeader, Section, SettingRow, SettingRows } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { ListCard, Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getInvoiceDetails, getPlatformSettings } from "@/server/billing/settings";
import { getBillingOverview } from "@/server/billing/subscriptions";
import { getRevenueOverview, readInvoicingSettings } from "@/server/billing/auto-invoices";
import { db } from "@/server/db/client";
import { todayIn } from "@/lib/format";
import { formatMoney, minorToInput } from "@/lib/money";
import { monthLabel, monthOf } from "@/lib/plan";
import { requirePlatformAdmin } from "@/web/auth";
import {
  updateInvoiceDetailsAction,
  updateInvoicingSettingsAction,
  updatePlatformSettingsAction,
} from "../actions";
import { InvoiceDetailsForm, InvoicingSettingsForm, PlatformSettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Billing" };

const VIEWS = [
  { id: "schools", label: "Schools" },
  { id: "revenue", label: "Revenue" },
  { id: "settings", label: "Settings" },
] as const;

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; view?: string }>;
}) {
  const user = await requirePlatformAdmin();
  const { month: asked, view: wanted } = await searchParams;
  const view = VIEWS.find((v) => v.id === wanted)?.id ?? "schools";
  const current = monthOf(todayIn("Africa/Accra"));
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) && asked <= current ? asked : current;
  const year = current.slice(0, 4);
  const [rows, settings, invoiceDetails, invoicing, revenue] = await Promise.all([
    view === "schools" ? getBillingOverview(db(), user.id, month) : [],
    view === "settings" ? getPlatformSettings(db(), user.id) : null,
    view === "settings" ? getInvoiceDetails(db(), user.id) : null,
    view === "settings" ? readInvoicingSettings(db()) : null,
    view === "revenue" ? getRevenueOverview(db(), user.id, year) : null,
  ]);
  const real = rows.filter((r) => !r.isDemo);
  const sum = (pick: (r: (typeof rows)[number]) => number) => real.reduce((n, r) => n + pick(r), 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Billing" />
      <Tabs
        label="Billing"
        current={view}
        tabs={VIEWS.map((v) => ({
          ...v,
          href: v.id === "schools" ? "/admin/billing" : `/admin/billing?view=${v.id}`,
        }))}
      />

      {view === "schools" && (
        <>
          <Figures
            items={[
              {
                label: "SMS charged",
                value: sum((r) => r.usage.billable).toLocaleString("en-GH", { maximumFractionDigits: 2 }),
                note: monthLabel(month),
              },
              { label: "Unpaid invoices", value: sum((r) => r.unpaidCount) },
              { label: "Schools", value: real.length, note: "Without demo schools" },
            ]}
          />
          <ListCard
            toolbar={
              <FilterForm action={"/admin/billing" as Route} label="Choose month">
                <FilterDate name="month" label="Month" value={month} max={current} month showLabel />
              </FilterForm>
            }
          >
            <Table>
              <caption className="sr-only">Billing by school, {monthLabel(month)}</caption>
              <THead>
                <tr>
                  <TH>School</TH>
                  <TH>Subscription</TH>
                  <TH className="hidden text-right sm:table-cell">Active students</TH>
                  <TH className="text-right">SMS charged</TH>
                  <TH className="hidden text-right md:table-cell">SMS charge</TH>
                  <TH className="hidden text-right lg:table-cell">Shared codes</TH>
                  <TH className="text-right">Unpaid</TH>
                </tr>
              </THead>
              <TBody>
                {rows.map((r) => (
                  <TR key={r.tenantId}>
                    <TD>
                      <Link
                        href={`/admin/schools/${r.tenantId}` as Route}
                        className="font-medium text-ink hover:text-accent hover:underline"
                      >
                        {r.name}
                      </Link>
                      <span className="mt-0.5 flex flex-wrap gap-1.5">
                        {r.isDemo && <Badge tone="caution">Demo</Badge>}
                        {r.schoolStatus === "suspended" && <Badge>Suspended</Badge>}
                      </span>
                    </TD>
                    <TD>
                      <SubscriptionBadge status={r.status} trialEndsOn={null} paidUntil={r.paidUntil} />
                    </TD>
                    <TD className="hidden text-right tabular-nums sm:table-cell">
                      {r.activeStudents.toLocaleString("en-GH")}
                    </TD>
                    <TD className="text-right tabular-nums">
                      {r.usage.billable.toLocaleString("en-GH", { maximumFractionDigits: 2 })}
                    </TD>
                    <TD className="hidden text-right tabular-nums md:table-cell">
                      {r.smsChargePesewas === null ? (
                        <span className="text-ink-3">No price</span>
                      ) : (
                        formatMoney(r.smsChargePesewas, r.currencyCode)
                      )}
                    </TD>
                    <TD className="hidden text-right tabular-nums lg:table-cell">{r.usage.sharedCodes}</TD>
                    <TD className="text-right tabular-nums">
                      {r.unpaidCount === 0 ? (
                        <span className="text-ink-3">—</span>
                      ) : (
                        <>
                          {formatMoney(r.unpaidPesewas, r.currencyCode)}
                          <span className="block text-sm text-ink-3">
                            {r.unpaidCount} {r.unpaidCount === 1 ? "invoice" : "invoices"}
                          </span>
                        </>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </ListCard>
        </>
      )}

      {revenue && (
        <Section title={`Revenue in ${year}`} description="Invoices issued this year, without void ones.">
          {revenue.byCurrency.length === 0 ? (
            <p className="text-base text-ink-3">None issued this year.</p>
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Revenue in {year}, by currency</caption>
                <THead>
                  <tr>
                    <TH>Currency</TH>
                    <TH numeric>Invoiced</TH>
                    <TH numeric>Paid</TH>
                    <TH numeric>Owed</TH>
                    <TH numeric>Overdue</TH>
                  </tr>
                </THead>
                <TBody>
                  {revenue.byCurrency.map((r) => (
                    <TR key={r.currencyCode}>
                      <TD>{r.currencyCode}</TD>
                      <TD numeric>{formatMoney(r.invoiced, r.currencyCode)}</TD>
                      <TD numeric>{formatMoney(r.collected, r.currencyCode)}</TD>
                      <TD numeric>{formatMoney(r.outstanding, r.currencyCode)}</TD>
                      <TD numeric>{formatMoney(r.overdue, r.currencyCode)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
          {revenue.byPlan.length > 0 && (
            <TableFrame>
              <Table>
                <caption className="sr-only">Schools and revenue in {year}, by plan</caption>
                <THead>
                  <tr>
                    <TH>Plan</TH>
                    <TH numeric>Schools</TH>
                    <TH numeric>Invoiced in {year}</TH>
                  </tr>
                </THead>
                <TBody>
                  {revenue.byPlan.map((p) => (
                    <TR key={`${p.planName}-${p.currencyCode}`}>
                      <TD>{p.planName}</TD>
                      <TD numeric>{p.schools}</TD>
                      <TD numeric>{formatMoney(p.invoiced, p.currencyCode)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
          {revenue.needPrice.length > 0 && (
            <p className="text-base text-ink-2">
              No price, so not invoiced automatically:{" "}
              {revenue.needPrice.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && ", "}
                  <Link href={`/admin/schools/${s.id}` as Route} className="text-accent hover:underline">
                    {s.name}
                  </Link>
                </span>
              ))}
              .
            </p>
          )}
        </Section>
      )}

      {settings && invoiceDetails && invoicing && (
        <SettingRows>
          <SettingRow
            title="Automatic invoices"
            description="Priced per term by school size. The census-day student count prices the term, year or month."
          >
            <InvoicingSettingsForm
              action={updateInvoicingSettingsAction}
              defaults={{
                autoInvoicing: invoicing.autoInvoicing,
                censusDays: invoicing.censusDays,
                invoiceDueDays: invoicing.invoiceDueDays,
                annualDiscount: String(invoicing.annualDiscountBp / 100),
                monthlySurcharge: String(invoicing.monthlySurchargeBp / 100),
              }}
            />
          </SettingRow>
          <SettingRow title="Message prices" description="For every school without its own setting.">
            <PlatformSettingsForm
              action={updatePlatformSettingsAction}
              defaults={{
                smsPrice: minorToInput(settings.smsPricePesewas, "GHS"),
                whatsappPrice: minorToInput(settings.whatsappPricePesewas, "GHS"),
                graceDays: settings.graceDays,
              }}
            />
          </SettingRow>
          <SettingRow title="Invoice details" description="Printed on every invoice.">
            <InvoiceDetailsForm
              action={updateInvoiceDetailsAction}
              defaults={{
                issuer: invoiceDetails.issuer ?? "",
                paymentInstructions: invoiceDetails.paymentInstructions ?? "",
              }}
            />
          </SettingRow>
        </SettingRows>
      )}
    </div>
  );
}

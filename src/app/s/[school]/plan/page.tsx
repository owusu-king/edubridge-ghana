import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Check, Minus } from "lucide-react";
import { InvoiceState, SubscriptionBadge, UsageTable } from "@/components/billing/billing-views";
import { Alert } from "@/components/ui/alert";
import { DescriptionList, Section } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { getSchoolBilling } from "@/server/billing/subscriptions";
import { getPlanOptions } from "@/server/billing/plans";
import { ActionButton } from "@/components/ui/action-forms";
import { Badge } from "@/components/ui/badge";
import { getDeliveryReport, SMS_KIND_LABELS } from "@/server/messages/delivery";
import { db } from "@/server/db/client";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { percentLabel } from "@/lib/pricing";
import { quoteForSchool } from "@/server/billing/auto-invoices";
import { NextInvoice } from "@/components/billing/next-invoice";
import { moneyFormatter } from "@/lib/money";
import { BILLING_PERIOD_LABELS, FEATURE_LABELS, PLAN_REQUEST_STATUS_LABELS } from "@/lib/plan";
import { ENTITLEMENT_SOURCE_LABELS, MODULES, PLAN_CHOICES, type ModuleState } from "@/lib/modules";
import type { PlanRequestRow } from "@/server/billing/plans";
import { schoolPath } from "@/lib/routes";
import {
  payInvoiceAction,
  requestModuleAction,
  requestPlanChangeAction,
  withdrawPlanRequestAction,
} from "./actions";
import { canPayOnline, invoicePaymentsFromEnv } from "@/server/billing/online-payments";
import { ModuleRequestDialog, PlanRequestForm } from "./plan-request";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Plan" };

const VIEWS = [
  { id: "plan", label: "Your plan" },
  { id: "modules", label: "Modules" },
  { id: "messages", label: "Messages" },
  { id: "invoices", label: "Invoices" },
] as const;

const of = (used: number, max: number | null, unit: string) =>
  max === null
    ? `${used.toLocaleString("en-GH")} ${unit} (no limit)`
    : `${used.toLocaleString("en-GH")} of ${max.toLocaleString("en-GH")} ${unit}`;

export default async function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  if (!allowed(ctx, "plan.view")) notFound();
  const view = VIEWS.find((v) => v.id === search.view)?.id ?? "plan";
  const [{ plan, usage, invoices }, delivery, options, quote] = await Promise.all([
    getSchoolBilling(db(), ctx),
    view === "messages" ? getDeliveryReport(db(), ctx) : null,
    getPlanOptions(db(), ctx),
    view === "invoices"
      ? quoteForSchool(db(), {
          tenantId: ctx.tenant.id,
          userId: ctx.userId,
          supportGrantId: ctx.support?.grantId,
        })
      : null,
  ]);
  const today = todayIn(ctx.tenant.timezone);
  const slug = ctx.tenant.slug;
  const payOnline = canPayOnline(ctx, invoicePaymentsFromEnv());
  const limit = (n: number | null, unit: string) =>
    n === null ? `no ${unit} limit` : `up to ${n.toLocaleString("en-GH")} ${unit}`;
  // Modules the school has, had or can ask for; modules not released to it are not shown.
  const available = new Map(options.available.map((a) => [a.id, a]));
  const shown = PLAN_CHOICES.filter(
    (id) => ctx.modules[id]?.state !== "off" || available.has(id) || MODULES[id].stage === "general",
  );
  const whatsapp = ctx.features.includes("whatsapp");

  const base = schoolPath(slug, "plan");
  const unpaid = invoices.filter((v) => v.state === "open" || v.state === "overdue");
  const overdue = unpaid.some((v) => v.state === "overdue");

  return (
    <div className="space-y-6">
      <Tabs
        label="Plan"
        current={view}
        tabs={VIEWS.map((v) => ({ ...v, href: v.id === "plan" ? base : `${base}?view=${v.id}` }))}
      />
      {view === "plan" && unpaid.length > 0 && (
        <Alert tone={overdue ? "critical" : "info"}>
          {unpaid.length === 1 ? `Invoice ${unpaid[0]!.invoiceNumber} is` : `${unpaid.length} invoices are`}{" "}
          {overdue ? "overdue" : "due"}.{" "}
          <Link href={`${base}?view=invoices` as Route} className="font-medium underline">
            See invoices
          </Link>
        </Alert>
      )}
      {view === "plan" && (
        <Section title={`${plan.planName} plan`} description="Set by EduBridge.">
          <DescriptionList
            items={[
              {
                term: "Subscription",
                detail: (
                  <SubscriptionBadge
                    status={plan.status}
                    trialEndsOn={plan.trialEndsOn}
                    paidUntil={plan.paidUntil}
                  />
                ),
              },
              {
                term: "Price",
                detail: plan.pricePesewas ? (
                  `${showMoney(plan.pricePesewas)} ${BILLING_PERIOD_LABELS[plan.billingPeriod].toLowerCase()} (agreed)`
                ) : plan.priceBands ? (
                  <div className="max-w-sm">
                    <p className="text-sm text-ink-3">
                      Per term, by active students. You pay{" "}
                      {BILLING_PERIOD_LABELS[plan.billingPeriod].toLowerCase()}.
                    </p>
                    <ul className="mt-1">
                      {plan.priceBands.map((b, i) => (
                        <li key={b.upTo} className="flex justify-between gap-4 py-0.5 tabular-nums">
                          <span className="text-ink-2">
                            {i === 0
                              ? `Up to ${b.upTo}`
                              : `${plan.priceBands![i - 1]!.upTo + 1} to ${b.upTo.toLocaleString("en-GH")}`}
                          </span>
                          {showMoney(b.termlyMinor)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <span className="text-ink-3">Not set</span>
                ),
              },
              ...(plan.discountBp && (plan.discountUntil === null || plan.discountUntil >= today)
                ? [
                    {
                      term: "Discount",
                      detail: `${plan.discountLabel ?? "Discount"}: ${percentLabel(plan.discountBp)} off${
                        plan.discountUntil ? ` until ${formatCalendarDate(plan.discountUntil)}` : ""
                      }`,
                    },
                  ]
                : []),
              {
                term: "Active students",
                detail: (
                  <span className="tabular">{of(plan.activeStudents, plan.maxStudents, "students")}</span>
                ),
              },
              {
                term: "Active campuses",
                detail: (
                  <span className="tabular">{of(plan.activeCampuses, plan.maxCampuses, "campuses")}</span>
                ),
              },
              {
                term: "SMS",
                detail:
                  plan.maxSmsPerMonth !== null ? (
                    `Up to ${plan.maxSmsPerMonth.toLocaleString("en-GH")} a month included. Ask EduBridge for more.`
                  ) : plan.smsPricePesewas !== null ? (
                    `${showMoney(plan.smsPricePesewas)} per message`
                  ) : (
                    <span className="text-ink-3">Not set</span>
                  ),
              },
              ...(whatsapp
                ? [
                    {
                      term: "WhatsApp price",
                      detail:
                        plan.whatsappPricePesewas !== null ? (
                          `${showMoney(plan.whatsappPricePesewas)} per message`
                        ) : (
                          <span className="text-ink-3">Not set</span>
                        ),
                    },
                  ]
                : []),
              {
                term: "SMS this month",
                detail: (
                  <span className="tabular">
                    {of(
                      plan.smsThisMonth,
                      plan.maxSmsPerMonth === null ? null : plan.maxSmsPerMonth + plan.smsTopUpThisMonth,
                      "SMS",
                    )}
                    {plan.smsTopUpThisMonth > 0 &&
                      ` (${plan.smsTopUpThisMonth.toLocaleString("en-GH")} added this month)`}
                  </span>
                ),
              },
            ]}
          />
        </Section>
      )}

      {view === "plan" && (
        <Section title="Change your plan" description="EduBridge confirms the price with you first.">
          {options.pending ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="space-y-1">
                <p className="text-base font-medium text-ink">
                  {describeRequest(options.pending)}{" "}
                  <Badge tone="accent">{PLAN_REQUEST_STATUS_LABELS.pending}</Badge>
                </p>
                {options.pending.message && <p className="text-sm text-ink-2">“{options.pending.message}”</p>}
                <p className="text-sm text-ink-3">
                  Asked by {options.pending.requestedBy} on{" "}
                  {formatDateTime(options.pending.createdAt, ctx.tenant.timezone)}
                </p>
              </div>
              {options.canRequest && (
                <ActionButton
                  action={withdrawPlanRequestAction.bind(null, slug, options.pending.id)}
                  label="Withdraw"
                  ariaLabel="Withdraw the plan change request"
                />
              )}
            </div>
          ) : options.canRequest ? (
            <PlanRequestForm
              action={requestPlanChangeAction.bind(null, slug)}
              plans={options.plans.map((p) => ({
                id: p.id,
                name: p.name,
                description: p.description,
                current: p.current,
                summary: [
                  p.features.map((f) => FEATURE_LABELS[f].name).join(", ") || "Core records only",
                  `${p.maxCampuses} ${p.maxCampuses === 1 ? "campus" : "campuses"}`,
                  limit(p.maxStudents, "students"),
                  limit(p.maxSmsPerMonth, "SMS a month"),
                ].join(" · "),
              }))}
            />
          ) : (
            <p className="text-base text-ink-3">The Proprietor can request a change.</p>
          )}
          {options.history.length > 0 && (
            <ul aria-label="Earlier requests" className="divide-y divide-line border-y border-line">
              {options.history.map((r) => (
                <li key={r.id} className="py-3 text-sm">
                  <span className="text-ink">{describeRequest(r)}</span>{" "}
                  <span className="text-ink-3">
                    · {PLAN_REQUEST_STATUS_LABELS[r.status]}
                    {r.decidedAt ? ` on ${formatCalendarDate(r.decidedAt.toISOString().slice(0, 10))}` : ""}
                    {r.decisionNote ? `: ${r.decisionNote}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {view === "modules" && (
        <Section
          title="Modules"
          description="Every plan also includes students, classes, fees, receipts, announcements, timetable and insights."
        >
          <ul className="divide-y divide-line border-y border-line">
            {shown.map((id) => {
              const state = ctx.modules[id];
              const active = state?.state === "active";
              const readOnly = state?.state === "read_only";
              const grant = options.grants.find((g) => g.module === id && !g.endedAt);
              const offer = available.get(id);
              const price =
                offer?.prices.find((p) => p.billingPeriod === plan.billingPeriod) ?? offer?.prices[0];
              const priceNote = price
                ? `${showMoney(price.pricePesewas)} ${BILLING_PERIOD_LABELS[price.billingPeriod].toLowerCase()}${price.unit === "per_student" ? " per active student" : ""}`
                : null;
              return (
                <li
                  key={id}
                  className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full ${active ? "bg-positive-soft text-positive" : "bg-subtle text-ink-3"}`}
                    >
                      {active ? <Check className="size-3.5" /> : <Minus className="size-3.5" />}
                    </span>
                    <div className="min-w-0">
                      <p className="text-base text-ink">{MODULES[id].name}</p>
                      <p className="text-sm text-ink-3">{MODULES[id].description}</p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 max-sm:pl-8 sm:max-w-xs">
                    <span className="text-sm text-ink-3 sm:text-right">{moduleStatus(state)}</span>
                    {options.canRequest && !options.pending && (
                      <>
                        {!active && !readOnly && offer && !state?.missing.length && (
                          <ModuleRequestDialog
                            action={requestModuleAction.bind(null, slug, "add_module", id)}
                            kind="add_module"
                            moduleName={MODULES[id].name}
                            priceNote={priceNote}
                          />
                        )}
                        {active && state?.source !== "plan" && grant && grant.endsOn === null && (
                          <ModuleRequestDialog
                            action={requestModuleAction.bind(null, slug, "cancel_module", id)}
                            kind="cancel_module"
                            moduleName={MODULES[id].name}
                          />
                        )}
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
      )}

      {view === "messages" && (
        <Section title="SMS sent" description="Charged SMS by month, in SMS segments.">
          <UsageTable usage={usage} />
        </Section>
      )}

      {view === "messages" && delivery && (
        <Section
          title="Delivery"
          description={`Last ${delivery.days} days. Undelivered messages are never charged.`}
          help="Sent means the provider accepted it. Undelivered messages are retried for about 15 minutes."
        >
          {delivery.rows.length === 0 ? (
            <p className="text-base text-ink-3">No SMS in {delivery.days} days.</p>
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">SMS delivery, last {delivery.days} days</caption>
                <THead>
                  <tr>
                    <TH>Kind</TH>
                    <TH numeric>Sent</TH>
                    <TH numeric>Waiting</TH>
                    <TH numeric>Not delivered</TH>
                    <TH numeric className="hidden sm:table-cell">
                      SMS charged
                    </TH>
                    {whatsapp && (
                      <TH numeric className="hidden md:table-cell">
                        By WhatsApp (delivered)
                      </TH>
                    )}
                  </tr>
                </THead>
                <TBody>
                  {delivery.rows.map((r) => (
                    <TR key={r.kind}>
                      <TD>{SMS_KIND_LABELS[r.kind]}</TD>
                      <TD numeric>{r.sent}</TD>
                      <TD numeric>{r.waiting}</TD>
                      <TD numeric className={r.failed ? "text-critical" : undefined}>
                        {r.failed}
                      </TD>
                      <TD numeric className="hidden sm:table-cell">
                        {r.segments}
                      </TD>
                      {whatsapp && (
                        <TD numeric className="hidden md:table-cell">
                          {r.whatsapp} ({r.delivered})
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
          {delivery.failures.length > 0 && (
            <TableFrame>
              <Table>
                <caption className="sr-only">Messages not delivered</caption>
                <THead>
                  <tr>
                    <TH>Not delivered</TH>
                    <TH>To</TH>
                    <TH className="hidden sm:table-cell">Reason</TH>
                  </tr>
                </THead>
                <TBody>
                  {delivery.failures.map((f, i) => (
                    <TR key={i}>
                      <TD>
                        {SMS_KIND_LABELS[f.kind]}
                        <span className="block text-sm text-ink-3">
                          {formatDateTime(f.queuedAt, ctx.tenant.timezone)}
                        </span>
                      </TD>
                      <TD className="tabular-nums">
                        {f.recipient}
                        {f.student && <span className="block text-sm text-ink-3">{f.student}</span>}
                      </TD>
                      <TD className="hidden text-sm text-ink-2 sm:table-cell">{f.reason ?? "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {view === "invoices" && quote && (quote.status !== "none" || quote.period) && (
        <Section title="Next invoice" description="If anything looks wrong, ask EduBridge.">
          <NextInvoice quote={quote} audience="school" />
        </Section>
      )}

      {view === "invoices" && (
        <Section title="Invoices from EduBridge">
          {invoices.length === 0 ? (
            <p className="text-base text-ink-3">No invoices yet.</p>
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Invoices from EduBridge</caption>
                <THead>
                  <tr>
                    <TH>Invoice</TH>
                    <TH className="hidden sm:table-cell">Period</TH>
                    <TH className="hidden md:table-cell">Due</TH>
                    <TH className="text-right">Amount</TH>
                    <TH>Status</TH>
                    <TH className="sr-only">Pay or download</TH>
                  </tr>
                </THead>
                <TBody>
                  {invoices.map((invoice) => (
                    <TR key={invoice.id}>
                      <TD>
                        <span className="font-mono text-sm text-ink">{invoice.invoiceNumber}</span>
                        <span className="block text-sm text-ink-3">
                          Issued {formatCalendarDate(invoice.issuedOn)}
                        </span>
                      </TD>
                      <TD className="hidden sm:table-cell">
                        {formatCalendarDate(invoice.periodStartsOn)} –{" "}
                        {formatCalendarDate(invoice.periodEndsOn)}
                      </TD>
                      <TD className="hidden md:table-cell">{formatCalendarDate(invoice.dueOn)}</TD>
                      <TD className="text-right tabular-nums">{showMoney(invoice.totalPesewas)}</TD>
                      <TD>
                        <InvoiceState invoice={invoice} />
                      </TD>
                      <TD className="text-right">
                        {payOnline && (invoice.state === "open" || invoice.state === "overdue") && (
                          <span className="mr-2 inline-flex">
                            <ActionButton
                              action={payInvoiceAction.bind(null, slug, invoice.id)}
                              label="Pay online"
                              variant="primary"
                              ariaLabel={`Pay ${invoice.invoiceNumber} online`}
                            />
                          </span>
                        )}
                        <a
                          href={`${schoolPath(slug, "plan/invoices")}/${invoice.id}`}
                          className="text-sm font-medium text-accent hover:underline"
                          aria-label={`Download ${invoice.invoiceNumber} as PDF`}
                        >
                          PDF
                        </a>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}
    </div>
  );
}

function describeRequest(r: PlanRequestRow): string {
  if (r.kind === "add_module" && r.module) return `Add ${MODULES[r.module].name}`;
  if (r.kind === "cancel_module" && r.module) return `Cancel ${MODULES[r.module].name}`;
  return r.presetName ? `Move to ${r.presetName}` : "Plan change";
}

const nextDay = (iso: string) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

/** Why the school has a module (or not), in words (ENT-05). */
function moduleStatus(state: ModuleState | undefined): string {
  if (!state || state.state === "off") {
    if (state?.missing.length)
      return `Needs ${state.missing.map((m) => MODULES[m].name).join(" and ")} first.`;
    return "Not included.";
  }
  if (state.state === "read_only")
    return `Read-only since ${formatCalendarDate(nextDay(state.endsOn ?? ""))}: view and export only. Add it again to make changes.`;
  if (state.source === "plan" || state.source === "core") return "In your plan.";
  const how = state.source ? ENTITLEMENT_SOURCE_LABELS[state.source] : "Included";
  return state.endsOn ? `${how}, until ${formatCalendarDate(state.endsOn)}.` : `${how}.`;
}

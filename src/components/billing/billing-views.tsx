import { StatusText } from "@/components/ui/badge";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { MonthUsage, SubscriptionInvoice } from "@/server/billing/subscriptions";
import { formatCalendarDate } from "@/lib/format";
import { monthLabel, SUBSCRIPTION_STATUS_LABELS, type SubscriptionStatus } from "@/lib/plan";

/** "Trial, ends 30 Nov 2026" or "Active, paid until 18 Dec 2026", with a status colour and words. */
export function SubscriptionBadge({
  status,
  trialEndsOn,
  paidUntil,
}: {
  status: SubscriptionStatus;
  trialEndsOn: string | null;
  paidUntil: string | null;
}) {
  const tone = status === "active" ? "positive" : status === "trial" ? "neutral" : "caution";
  const detail =
    status === "trial" && trialEndsOn
      ? `, ends ${formatCalendarDate(trialEndsOn)}`
      : paidUntil
        ? `, paid until ${formatCalendarDate(paidUntil)}`
        : "";
  return (
    <StatusText tone={tone}>
      {SUBSCRIPTION_STATUS_LABELS[status]}
      {detail}
    </StatusText>
  );
}

export function InvoiceState({ invoice }: { invoice: SubscriptionInvoice }) {
  switch (invoice.state) {
    case "paid":
      return (
        <StatusText tone="positive">
          Paid {invoice.paidOn ? formatCalendarDate(invoice.paidOn) : ""}
        </StatusText>
      );
    case "void":
      return <StatusText tone="neutral">Void</StatusText>;
    case "overdue":
      return <StatusText tone="critical">Overdue</StatusText>;
    default:
      return <StatusText tone="caution">Due</StatusText>;
  }
}

/** SMS by month: what is billed, shared sign-in codes (not billed yet) and messages not delivered. */
export function UsageTable({ usage }: { usage: MonthUsage[] }) {
  return (
    <TableFrame>
      <Table>
        <caption className="sr-only">SMS by month</caption>
        <THead>
          <tr>
            <TH>Month</TH>
            <TH className="hidden text-right sm:table-cell">Reminders</TH>
            <TH className="hidden text-right md:table-cell">Absences</TH>
            <TH className="hidden text-right sm:table-cell">Codes</TH>
            <TH className="hidden text-right md:table-cell">Shared</TH>
            <TH className="hidden text-right md:table-cell">Other</TH>
            <TH className="hidden text-right sm:table-cell">Not delivered</TH>
            <TH className="text-right">Charged</TH>
            <TH className="text-right">WhatsApp</TH>
          </tr>
        </THead>
        <TBody>
          {usage.map((u) => (
            <TR key={u.month}>
              <TD className="whitespace-nowrap">{monthLabel(u.month)}</TD>
              <TD className="hidden text-right tabular-nums sm:table-cell">{u.reminders}</TD>
              <TD className="hidden text-right tabular-nums md:table-cell">{u.absenceAlerts}</TD>
              <TD className="hidden text-right tabular-nums sm:table-cell">{u.codes}</TD>
              <TD className="hidden text-right tabular-nums md:table-cell">{u.sharedCodes}</TD>
              <TD className="hidden text-right tabular-nums md:table-cell">{u.familyMessages}</TD>
              <TD className="hidden text-right tabular-nums sm:table-cell">{u.undelivered}</TD>
              <TD className="text-right font-medium tabular-nums">
                {u.billable.toLocaleString("en-GH", { maximumFractionDigits: 2 })}
              </TD>
              <TD className="text-right tabular-nums">{u.whatsapp}</TD>
            </TR>
          ))}
        </TBody>
      </Table>
      <p className="border-t border-line px-4 py-2 text-sm text-ink-3">
        Counted in segments: 160 characters each, or 70 with symbols such as ₵. Codes are for signing in.
        Other: receipts, announcements, invitations, fees-billed notices, application codes, consent forms and
        event reminders. Shared codes went to a number several schools have on file; each pays an equal share.
        Undelivered messages are never charged. WhatsApp messages are counted one each, at the WhatsApp price.
      </p>
    </TableFrame>
  );
}

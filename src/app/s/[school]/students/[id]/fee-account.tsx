import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { StudentAccount } from "@/server/fees/ledger";
import { formatCalendarDate } from "@/lib/format";
import { formatMoney, minorToInput } from "@/lib/money";
import { cn } from "@/lib/cn";
import Link from "next/link";
import { schoolPath } from "@/lib/routes";
import { formatPercent, type Concession } from "@/server/fees/concessions";
import type { PaymentPlan } from "@/server/fees/payment-plans";
import type { MobileMoneyRequestRow } from "@/server/mobile-money/requests";
import { PaymentPlanView } from "./payment-plan";
import { MobileMoneyRequests } from "./mobile-money";
import { MobileMoneyDialog, type PayerPhone } from "./mobile-money-controls";
import { AccountMenu, RemindMenu, StatementMenu } from "./fee-actions";
import {
  addConcessionAction,
  createPaymentPlanAction,
  endConcessionAction,
  recordAdjustmentAction,
  requestMobileMoneyAction,
  sendReminderAction,
  reverseEntryAction,
  setOpeningBalanceAction,
} from "./account-actions";
import { EndConcessionButton, ReverseEntryDialog } from "./account-controls";

/** "GH₵840.00 owed", "GH₵20.00 in credit" or "Nothing owed". */
export function balanceText(pesewas: number, currency: string): string {
  if (pesewas > 0) return `${formatMoney(pesewas, currency)} owed`;
  if (pesewas < 0) return `${formatMoney(-pesewas, currency)} in credit`;
  return "Nothing owed";
}

/** The student's fee statement: every entry, oldest first, with a running balance. */
export function FeeAccount({
  currency,
  slug,
  account,
  canManage,
  canRecordPayment,
  today,
  openingAsOf,
  concessions,
  feeItems,
  plan,
  mobileMoney,
  outreach,
}: {
  /** The school's currency (ISO 4217). */
  currency: string;
  slug: string;
  account: StudentAccount;
  canManage: boolean;
  canRecordPayment: boolean;
  today: string;
  /** Set when the student has no opening balance yet and the user may add one. */
  openingAsOf?: string;
  concessions: Concession[];
  /** Active fee items, for adding discounts. */
  feeItems: { value: string; label: string }[];
  plan: PaymentPlan | null;
  mobileMoney: {
    /** Whether prompts can be sent (a provider is configured). */
    enabled: boolean;
    testMode: boolean;
    testHint: string | null;
    /** The networks of the school's country. */
    networks: { id: string; label: string }[];
    requests: MobileMoneyRequestRow[];
    phones: PayerPhone[];
    timeZone: string;
  };
  /** Statement download and reminders to the family. */
  outreach: {
    statementHref: string;
    /** When the student has brothers or sisters sharing a guardian: their family statement. */
    familyStatementHref?: string | null;
    /** Set when the person may remind families, this one owes and a guardian has a phone number. */
    reminder: {
      contactName: string;
      phone: string;
      remindedToday: boolean;
      smsPreview: string;
      whatsappHref: string;
    } | null;
  };
}) {
  const studentId = account.student.id;
  const owes = account.balancePesewas > 0;
  const activeConcessions = concessions.filter((c) => c.status === "active");
  return (
    <section className="space-y-6">
      <h2 className="sr-only">Fees</h2>
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-lg font-semibold whitespace-nowrap text-ink tabular-nums">
          {balanceText(account.balancePesewas, currency)}
        </p>
        <div className="action-group flex flex-wrap items-center gap-2">
          <StatementMenu
            href={outreach.statementHref}
            familyHref={outreach.familyStatementHref}
            today={today}
          />
          {outreach.reminder && (
            <RemindMenu
              sms={
                outreach.reminder.remindedToday
                  ? null
                  : {
                      action: sendReminderAction.bind(null, slug, studentId),
                      contactName: outreach.reminder.contactName,
                      phone: outreach.reminder.phone,
                      preview: outreach.reminder.smsPreview,
                    }
              }
              whatsappHref={outreach.reminder.whatsappHref}
            />
          )}
          {canRecordPayment && mobileMoney.enabled && (
            <MobileMoneyDialog
              currency={currency}
              action={requestMobileMoneyAction.bind(null, slug, studentId)}
              studentName={account.student.name}
              defaultAmount={owes ? minorToInput(account.balancePesewas, currency) : ""}
              phones={mobileMoney.phones}
              testMode={mobileMoney.testMode}
              testHint={mobileMoney.testHint}
              networks={mobileMoney.networks}
            />
          )}
          {canManage && (
            <AccountMenu
              name={account.student.name}
              adjustment={{ currency, action: recordAdjustmentAction.bind(null, slug, studentId) }}
              concession={
                feeItems.length > 0
                  ? { currency, action: addConcessionAction.bind(null, slug, studentId), items: feeItems }
                  : undefined
              }
              plan={
                !plan && owes
                  ? {
                      currency,
                      action: createPaymentPlanAction.bind(null, slug, studentId),
                      defaultTotal: minorToInput(account.balancePesewas, currency),
                      firstDue: today,
                    }
                  : undefined
              }
              openingBalance={
                openingAsOf
                  ? {
                      currency,
                      action: setOpeningBalanceAction.bind(null, slug, studentId),
                      asOf: openingAsOf,
                    }
                  : undefined
              }
            />
          )}
        </div>
      </div>
      {plan && (
        <PaymentPlanView
          currency={currency}
          slug={slug}
          studentId={account.student.id}
          plan={plan}
          canManage={canManage}
        />
      )}
      {mobileMoney.requests.length > 0 && (
        <MobileMoneyRequests
          currency={currency}
          slug={slug}
          studentId={account.student.id}
          requests={mobileMoney.requests}
          timeZone={mobileMoney.timeZone}
          canCheck={canRecordPayment}
        />
      )}
      {activeConcessions.length > 0 && (
        <div className="space-y-1.5">
          <h3 className="text-sm font-medium text-ink">Scholarships and discounts</h3>
          <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
            {activeConcessions.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <span className="text-base text-ink">
                  {c.label}{" "}
                  <span className="text-ink-3">
                    ·{" "}
                    {c.percentBasisPoints !== null
                      ? formatPercent(c.percentBasisPoints)
                      : formatMoney(c.amountPesewas!, currency)}{" "}
                    off {c.feeItemName ?? "every fee item"}
                  </span>
                </span>
                {canManage && (
                  <EndConcessionButton
                    action={endConcessionAction.bind(null, slug, account.student.id, c.id)}
                    label={c.label}
                  />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {account.entries.length === 0 ? (
        <p className="text-base text-ink-3">No fees billed yet.</p>
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Fee statement for {account.student.name}</caption>
            <THead>
              <tr>
                <TH className="hidden sm:table-cell">Date</TH>
                <TH>Entry</TH>
                <TH className="text-right">Amount</TH>
                <TH className="hidden text-right sm:table-cell">Balance</TH>
                {canManage && (
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {account.entries.map((entry) => (
                <TR key={entry.id}>
                  <TD className="hidden whitespace-nowrap sm:table-cell">
                    {formatCalendarDate(entry.effectiveOn)}
                  </TD>
                  <TD>
                    {entry.paymentId ? (
                      <Link
                        href={schoolPath(slug, `fees/receipts/${entry.paymentId}`)}
                        className={cn("text-accent hover:underline", entry.reversed && "line-through")}
                      >
                        {entry.description}
                      </Link>
                    ) : (
                      <span className={cn("text-ink", entry.reversed && "text-ink-3 line-through")}>
                        {entry.description}
                      </span>
                    )}
                    <span className="block text-sm text-ink-3 sm:hidden">
                      {formatCalendarDate(entry.effectiveOn)}
                    </span>
                    {entry.reversed && <span className="block text-sm text-ink-3">Reversed</span>}
                  </TD>
                  <TD className="text-right whitespace-nowrap tabular-nums">
                    {formatMoney(entry.amountPesewas, currency)}
                  </TD>
                  <TD className="hidden text-right whitespace-nowrap tabular-nums sm:table-cell">
                    {formatMoney(entry.balancePesewas, currency)}
                  </TD>
                  {canManage && (
                    <TD className="text-right">
                      {!entry.reversed && entry.kind !== "reversal" && entry.kind !== "payment" && (
                        <ReverseEntryDialog
                          action={reverseEntryAction.bind(null, slug, account.student.id, entry.id)}
                          description={entry.description}
                          amount={formatMoney(entry.amountPesewas, currency)}
                        />
                      )}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </section>
  );
}

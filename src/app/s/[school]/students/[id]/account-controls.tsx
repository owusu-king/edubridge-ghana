"use client";

import { useState } from "react";
import { Banknote } from "lucide-react";
import { DateInput } from "@/components/ui/date-field";
import { Field, Input, Select } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import type { FormState } from "@/web/forms";
import { currencySymbol } from "@/lib/money";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function ReverseEntryDialog({
  action,
  description,
  amount,
}: {
  action: Action;
  description: string;
  amount: string;
}) {
  return (
    <FormDialog
      trigger="Reverse"
      triggerVariant="danger-quiet"
      triggerSize="sm"
      triggerLabel={`Reverse ${description}`}
      title="Reverse this entry?"
      description={`${description}, ${amount}. An opposite entry is added; the original stays, marked as reversed.`}
      submitLabel="Reverse entry"
      danger
      action={action}
    >
      {(state) => (
        <Field
          label="Reason"
          description="Shown on the statement and audit log."
          error={state.fieldErrors?.reason}
        >
          {(p) => <Input {...p} name="reason" defaultValue={state.values?.reason} required maxLength={120} />}
        </Field>
      )}
    </FormDialog>
  );
}

const METHODS = [
  { value: "cash", label: "Cash" },
  { value: "mobile_money", label: "Mobile Money" },
  { value: "bank_deposit", label: "Bank deposit" },
  { value: "bank_transfer", label: "Bank transfer" },
  { value: "cheque", label: "Cheque" },
];

export function RecordPaymentDialog({
  currency,
  action,
  studentName,
  payerName,
  today,
}: {
  /** The school's currency (ISO 4217). */
  currency: string;
  action: Action;
  studentName: string;
  payerName?: string;
  today: string;
}) {
  return (
    <FormDialog
      trigger={
        <>
          <Banknote aria-hidden="true" />
          Record payment
        </>
      }
      triggerVariant="primary"
      title="Record payment"
      description={`For ${studentName}. A receipt is issued at once.`}
      submitLabel="Record and issue receipt"
      action={action}
    >
      {(state) => <PaymentFields currency={currency} state={state} payerName={payerName} today={today} />}
    </FormDialog>
  );
}

function PaymentFields({
  currency,
  state,
  payerName,
  today,
}: {
  currency: string;
  state: FormState;
  payerName?: string;
  today: string;
}) {
  // One key per opened form: submitting it twice records a single payment.
  const [key] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState(state.values?.method ?? "cash");
  return (
    <>
      <input type="hidden" name="idempotencyKey" value={key} />
      <Field label={`Amount (${currencySymbol(currency)})`} error={state.fieldErrors?.amount}>
        {(p) => (
          <Input
            {...p}
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={state.values?.amount}
            required
            className="tabular-nums"
          />
        )}
      </Field>
      <Field label="Paid by" error={state.fieldErrors?.method}>
        {(p) => (
          <Select {...p} name="method" value={method} onChange={(e) => setMethod(e.target.value)}>
            {METHODS.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
      {method !== "cash" && (
        <Field
          label={
            method === "cheque"
              ? "Cheque number"
              : method === "mobile_money"
                ? "Transaction ID"
                : "Slip or reference number"
          }
          error={state.fieldErrors?.reference}
        >
          {(p) => (
            <Input {...p} name="reference" defaultValue={state.values?.reference} required maxLength={60} />
          )}
        </Field>
      )}
      {state.fieldErrors?.reference?.includes("is already on receipt") && (
        <label className="flex items-start gap-3 text-base text-ink">
          <input type="checkbox" name="confirmDuplicate" className="mt-1 size-4 accent-accent" />
          <span>A different payment with the same reference</span>
        </label>
      )}
      <Field
        label="Received from"
        description="Optional. Who brought the money."
        error={state.fieldErrors?.payerName}
      >
        {(p) => (
          <Input
            {...p}
            name="payerName"
            defaultValue={state.values?.payerName ?? payerName}
            maxLength={120}
          />
        )}
      </Field>
      <Field label="Date received" error={state.fieldErrors?.paidOn}>
        {(p) => (
          <DateInput {...p} name="paidOn" max={today} defaultValue={state.values?.paidOn ?? today} required />
        )}
      </Field>
    </>
  );
}

/* The four dialogs below open from the account's "⋯" menu (fee-actions.tsx). */
interface FromMenu {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AdjustmentDialog({
  currency,
  action,
  open,
  onOpenChange,
}: FromMenu & { currency: string; action: Action }) {
  return (
    <FormDialog
      trigger={null}
      open={open}
      onOpenChange={onOpenChange}
      title="Add a charge or credit"
      description="For one-offs outside the fee structure, such as a lost book."
      submitLabel="Add to account"
      action={action}
    >
      {(state) => (
        <>
          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-sm font-medium text-ink">Type</legend>
            {[
              { value: "charge", label: "Charge: the family owes more" },
              { value: "credit", label: "Credit: the family owes less" },
            ].map((o) => (
              <label key={o.value} className="flex items-center gap-2.5 text-base text-ink">
                <input
                  type="radio"
                  name="direction"
                  value={o.value}
                  defaultChecked={(state.values?.direction ?? "charge") === o.value}
                  className="size-4 accent-ink"
                />
                {o.label}
              </label>
            ))}
          </fieldset>
          <Field label={`Amount (${currencySymbol(currency)})`} error={state.fieldErrors?.amount}>
            {(p) => (
              <Input
                {...p}
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={state.values?.amount}
                required
              />
            )}
          </Field>
          <Field
            label="What it is for"
            description="Shown on the statement."
            error={state.fieldErrors?.description}
          >
            {(p) => (
              <Input
                {...p}
                name="description"
                defaultValue={state.values?.description}
                required
                maxLength={120}
              />
            )}
          </Field>
        </>
      )}
    </FormDialog>
  );
}

export function OpeningBalanceDialog({
  currency,
  action,
  asOf,
  open,
  onOpenChange,
}: FromMenu & {
  currency: string;
  action: Action;
  asOf: string;
}) {
  return (
    <FormDialog
      trigger={null}
      open={open}
      onOpenChange={onOpenChange}
      title="Opening balance"
      description="What the family owed, or had paid ahead, before EduBridge."
      submitLabel="Record opening balance"
      action={action}
    >
      {(state) => (
        <>
          <Field
            label={`Balance (${currencySymbol(currency)})`}
            description="Such as 450.50 owed, or -120 in credit."
            error={state.fieldErrors?.amount}
          >
            {(p) => (
              <Input
                {...p}
                name="amount"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={state.values?.amount}
                required
              />
            )}
          </Field>
          <Field
            label="As of"
            description="Usually the day before the term began."
            error={state.fieldErrors?.asOf}
          >
            {(p) => <DateInput {...p} name="asOf" defaultValue={state.values?.asOf ?? asOf} required />}
          </Field>
        </>
      )}
    </FormDialog>
  );
}

export function AddConcessionDialog({
  currency,
  action,
  items,
  open,
  onOpenChange,
}: FromMenu & {
  /** The school's currency (ISO 4217). */
  currency: string;
  action: Action;
  items: { value: string; label: string }[];
}) {
  return (
    <FormDialog
      trigger={null}
      open={open}
      onOpenChange={onOpenChange}
      title="Add a scholarship or discount"
      description="Applied at each term's billing."
      submitLabel="Add"
      action={action}
    >
      {(state) => <ConcessionFields currency={currency} state={state} items={items} />}
    </FormDialog>
  );
}

function ConcessionFields({
  currency,
  state,
  items,
}: {
  currency: string;
  state: FormState;
  items: { value: string; label: string }[];
}) {
  const [kind, setKind] = useState(state.values?.kind ?? "percent");
  return (
    <>
      <Field
        label="Name"
        description="Such as Staff child or Sibling discount."
        error={state.fieldErrors?.label}
      >
        {(p) => <Input {...p} name="label" defaultValue={state.values?.label} required maxLength={60} />}
      </Field>
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-sm font-medium text-ink">Discount</legend>
        {[
          { value: "percent", label: "A percentage" },
          { value: "amount", label: "Fixed amount" },
        ].map((o) => (
          <label key={o.value} className="flex items-center gap-2.5 text-base text-ink">
            <input
              type="radio"
              name="kind"
              value={o.value}
              checked={kind === o.value}
              onChange={() => setKind(o.value)}
              className="size-4 accent-ink"
            />
            {o.label}
          </label>
        ))}
      </fieldset>
      <Field
        label={kind === "percent" ? "Percentage (%)" : `Amount (${currencySymbol(currency)})`}
        error={state.fieldErrors?.value}
      >
        {(p) => (
          <Input
            {...p}
            name="value"
            inputMode="decimal"
            autoComplete="off"
            defaultValue={state.values?.value}
            required
          />
        )}
      </Field>
      <Field label="Applies to" error={state.fieldErrors?.feeItemId}>
        {(p) => (
          <Select
            {...p}
            name="feeItemId"
            defaultValue={state.values?.feeItemId ?? (kind === "amount" ? items[0]?.value : "")}
          >
            {kind === "percent" && <option value="">Every fee item</option>}
            {items.map((i) => (
              <option key={i.value} value={i.value}>
                {i.label}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </>
  );
}

export function EndConcessionButton({ action, label }: { action: Action; label: string }) {
  return (
    <FormDialog
      trigger="End"
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`End ${label}`}
      title={`End ${label}?`}
      description="Stops from the next billing. Reverse past discounts on the statement."
      submitLabel="End discount"
      danger
      action={action}
    />
  );
}

export function PaymentPlanDialog({
  currency,
  action,
  defaultTotal,
  firstDue,
  open,
  onOpenChange,
}: FromMenu & {
  /** The school's currency (ISO 4217). */
  currency: string;
  action: Action;
  defaultTotal: string;
  firstDue: string;
}) {
  return (
    <FormDialog
      trigger={null}
      open={open}
      onOpenChange={onOpenChange}
      title="Agree a payment plan"
      description="Splits the balance into equal instalments. Payments from now on count towards it."
      submitLabel="Agree plan"
      action={action}
    >
      {(state) => (
        <>
          <Field label={`Amount to spread (${currencySymbol(currency)})`} error={state.fieldErrors?.total}>
            {(p) => (
              <Input
                {...p}
                name="total"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={state.values?.total ?? defaultTotal}
                required
              />
            )}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Instalments" error={state.fieldErrors?.count}>
              {(p) => (
                <Select {...p} name="count" defaultValue={state.values?.count ?? "3"}>
                  {Array.from({ length: 11 }, (_, i) => i + 2).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Every" error={state.fieldErrors?.frequency}>
              {(p) => (
                <Select {...p} name="frequency" defaultValue={state.values?.frequency ?? "monthly"}>
                  <option value="monthly">Month</option>
                  <option value="fortnightly">Two weeks</option>
                  <option value="weekly">Week</option>
                </Select>
              )}
            </Field>
          </div>
          <Field label="First instalment due" error={state.fieldErrors?.firstDueOn}>
            {(p) => (
              <DateInput
                {...p}
                name="firstDueOn"
                min={firstDue}
                defaultValue={state.values?.firstDueOn ?? firstDue}
                required
              />
            )}
          </Field>
        </>
      )}
    </FormDialog>
  );
}

export function CancelPlanButton({ action }: { action: Action }) {
  return (
    <FormDialog
      trigger="Cancel plan"
      triggerVariant="ghost"
      triggerSize="sm"
      title="Cancel this payment plan?"
      description="Removes the schedule. Payments and balances stay."
      submitLabel="Cancel plan"
      danger
      action={action}
    />
  );
}

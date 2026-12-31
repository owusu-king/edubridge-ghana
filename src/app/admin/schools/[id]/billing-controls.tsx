"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-field";
import { besideField, Field, Input, Select, Textarea } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import {
  BILLING_PERIOD_LABELS,
  BILLING_PERIODS,
  SUBSCRIPTION_STATUS_LABELS,
  SUBSCRIPTION_STATUSES,
  type BillingPeriod,
  type SubscriptionStatus,
} from "@/lib/plan";
import type { FormState } from "@/web/forms";
import { currencySymbol } from "@/lib/money";
import { ModuleChoices } from "@/components/billing/module-choices";
import { FormMessage } from "@/components/ui/toast";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

function Message({ state }: { state: FormState }) {
  if (state.status === "idle" || !state.message) return null;
  return <FormMessage state={state} />;
}

export interface EntitlementDefaults {
  planName: string;
  maxCampuses: number;
  maxStudents: number | null;
  maxSmsPerMonth: number | null;
  features: string[];
}

/** The plan: name, limits and the modules it includes (TEN-05). */
export function EntitlementsForm({ action, defaults }: { action: Action; defaults: EntitlementDefaults }) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  const chosen = v ? (v.features ?? "").split(",") : defaults.features;
  return (
    <form action={formAction} className="space-y-6" noValidate>
      <Message state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Plan name" error={errors.planName}>
          {(p) => (
            <Input
              {...p}
              name="planName"
              defaultValue={v?.planName ?? defaults.planName}
              required
              maxLength={60}
            />
          )}
        </Field>
        <Field label="Campus limit" error={errors.maxCampuses}>
          {(p) => (
            <Input
              {...p}
              name="maxCampuses"
              type="number"
              inputMode="numeric"
              min={1}
              max={1000}
              defaultValue={v?.maxCampuses ?? defaults.maxCampuses}
              required
            />
          )}
        </Field>
        <Field label="Active student limit" description="Empty for no limit." error={errors.maxStudents}>
          {(p) => (
            <Input
              {...p}
              name="maxStudents"
              type="number"
              inputMode="numeric"
              min={1}
              defaultValue={v?.maxStudents ?? defaults.maxStudents ?? ""}
            />
          )}
        </Field>
        <Field
          label="SMS per month"
          description="Reminders and absence SMS. Empty: no limit."
          error={errors.maxSmsPerMonth}
        >
          {(p) => (
            <Input
              {...p}
              name="maxSmsPerMonth"
              type="number"
              inputMode="numeric"
              min={0}
              defaultValue={v?.maxSmsPerMonth ?? defaults.maxSmsPerMonth ?? ""}
            />
          )}
        </Field>
      </div>
      {errors.features && <p className="text-sm text-critical">{errors.features}</p>}
      <ModuleChoices chosen={chosen} describe />
      <Button type="submit" variant="secondary" pending={pending}>
        Save plan
      </Button>
    </form>
  );
}

export interface SubscriptionDefaults {
  status: SubscriptionStatus;
  billingPeriod: BillingPeriod;
  trialEndsOn: string | null;
  paidUntil: string | null;
  price: string;
  smsPrice: string;
  /** The platform's SMS price, shown as the default. */
  platformSmsPrice: string;
  settlementAccount: string;
  /** "" for the deployment's default. */
  mobileMoneyProvider: string;
  notes: string | null;
  discountPercent: string;
  discountLabel: string;
  discountUntil: string;
}

/** The subscription record (PLT-03): status, how often the school pays, price and dates. */
export function SubscriptionForm({
  currency,
  action,
  defaults,
  providerOptions,
}: {
  currency: string;
  action: Action;
  defaults: SubscriptionDefaults;
  /** Mobile Money providers platform staff can choose for this school. */
  providerOptions: { value: string; label: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  return (
    <form action={formAction} className="space-y-5" noValidate>
      <Message state={state} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Status" error={errors.status}>
          {(p) => (
            <Select {...p} name="status" defaultValue={v?.status ?? defaults.status}>
              {SUBSCRIPTION_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {SUBSCRIPTION_STATUS_LABELS[s]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Billed" error={errors.billingPeriod}>
          {(p) => (
            <Select {...p} name="billingPeriod" defaultValue={v?.billingPeriod ?? defaults.billingPeriod}>
              {BILLING_PERIODS.map((b) => (
                <option key={b} value={b}>
                  {BILLING_PERIOD_LABELS[b]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={`Agreed price (${currencySymbol(currency)})`}
          description="Per period. Empty: plan price for the school's size."
          error={errors.price}
        >
          {(p) => <Input {...p} name="price" inputMode="decimal" defaultValue={v?.price ?? defaults.price} />}
        </Field>
        <Field
          label={`SMS price (${currencySymbol(currency)})`}
          description={
            defaults.platformSmsPrice
              ? `Per message. Empty: platform price, GH₵${defaults.platformSmsPrice} (cedi schools only).`
              : "Empty: platform price (not set yet)."
          }
          error={errors.smsPrice}
        >
          {(p) => (
            <Input
              {...p}
              name="smsPrice"
              inputMode="decimal"
              defaultValue={v?.smsPrice ?? defaults.smsPrice}
            />
          )}
        </Field>
        <Field
          label="Mobile Money provider"
          description="For new prompts. Sent prompts stay with their provider."
          error={errors.mobileMoneyProvider}
        >
          {(p) => (
            <Select
              {...p}
              name="mobileMoneyProvider"
              defaultValue={v?.mobileMoneyProvider ?? defaults.mobileMoneyProvider}
            >
              {providerOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Paystack subaccount"
          description="Where Mobile Money settles (ACCT_…). Required before live payments."
          error={errors.settlementAccount}
        >
          {(p) => (
            <Input
              {...p}
              name="settlementAccount"
              className="font-mono"
              autoCapitalize="none"
              spellCheck={false}
              defaultValue={v?.settlementAccount ?? defaults.settlementAccount}
            />
          )}
        </Field>
        <Field label="Trial ends" error={errors.trialEndsOn}>
          {(p) => (
            <DateInput
              {...p}
              name="trialEndsOn"
              defaultValue={v?.trialEndsOn ?? defaults.trialEndsOn ?? ""}
            />
          )}
        </Field>
        <Field label="Paid until" error={errors.paidUntil}>
          {(p) => (
            <DateInput {...p} name="paidUntil" defaultValue={v?.paidUntil ?? defaults.paidUntil ?? ""} />
          )}
        </Field>
        <Field
          label="Discount (%)"
          description="On the plan and add-ons. Empty: none."
          error={errors.discountPercent}
        >
          {(p) => (
            <Input
              {...p}
              name="discountPercent"
              inputMode="decimal"
              defaultValue={v?.discountPercent ?? defaults.discountPercent}
            />
          )}
        </Field>
        <Field
          label="Discount name"
          description="Printed on invoices, like “Founding school”."
          error={errors.discountLabel}
        >
          {(p) => (
            <Input
              {...p}
              name="discountLabel"
              maxLength={60}
              defaultValue={v?.discountLabel ?? defaults.discountLabel}
            />
          )}
        </Field>
        <Field label="Discount until" description="Empty: until removed." error={errors.discountUntil}>
          {(p) => (
            <DateInput
              {...p}
              name="discountUntil"
              defaultValue={v?.discountUntil ?? defaults.discountUntil}
            />
          )}
        </Field>
        <Field
          label="Notes"
          description="Only EduBridge staff see this."
          error={errors.notes}
          className="sm:col-span-2"
        >
          {(p) => (
            <Textarea
              {...p}
              name="notes"
              rows={2}
              maxLength={500}
              defaultValue={v?.notes ?? defaults.notes ?? ""}
            />
          )}
        </Field>
      </div>
      <Button type="submit" variant="secondary" pending={pending}>
        Save subscription
      </Button>
    </form>
  );
}

export interface InvoiceSuggestion {
  periodStartsOn: string;
  periodEndsOn: string;
  dueOn: string;
  lines: { description: string; quantity: string; unitPrice: string }[];
}

const BLANK_LINE = { description: "", quantity: "", unitPrice: "" };

/** Issues an invoice. Lines are prefilled from the plan and last month's SMS; blank rows are ignored. */
export function IssueInvoiceDialog({
  currency,
  action,
  suggestion,
}: {
  /** The school's currency (ISO 4217). */
  currency: string;
  action: Action;
  suggestion: InvoiceSuggestion;
}) {
  const lines = [...suggestion.lines, BLANK_LINE, BLANK_LINE, BLANK_LINE].slice(
    0,
    Math.max(4, suggestion.lines.length + 1),
  );
  return (
    <FormDialog
      trigger="Issue invoice"
      triggerVariant="primary"
      title="Issue an invoice"
      description="An issued invoice cannot be changed, only marked paid or voided. Each line is quantity × unit price."
      submitLabel="Issue invoice"
      size="lg"
      action={action}
    >
      {(state) => {
        const errors = state.fieldErrors ?? {};
        const v = state.values;
        return (
          <div className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Period from" error={errors.periodStartsOn}>
                {(p) => (
                  <DateInput
                    {...p}
                    name="periodStartsOn"
                    defaultValue={v?.periodStartsOn ?? suggestion.periodStartsOn}
                    required
                  />
                )}
              </Field>
              <Field label="Period to" error={errors.periodEndsOn}>
                {(p) => (
                  <DateInput
                    {...p}
                    name="periodEndsOn"
                    defaultValue={v?.periodEndsOn ?? suggestion.periodEndsOn}
                    required
                  />
                )}
              </Field>
              <Field label="Due on" error={errors.dueOn}>
                {(p) => (
                  <DateInput {...p} name="dueOn" defaultValue={v?.dueOn ?? suggestion.dueOn} required />
                )}
              </Field>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-ink">
                Lines: description, quantity, unit price ({currencySymbol(currency)})
              </legend>
              {errors.lines && <p className="text-sm text-critical">{errors.lines}</p>}
              {lines.map((line, i) => (
                <div key={i} className="grid grid-cols-[1fr_5rem_7rem] gap-2">
                  <Input
                    name="lineDescription"
                    aria-label={`Line ${i + 1}: description`}
                    defaultValue={line.description}
                    maxLength={120}
                  />
                  <Input
                    name="lineQuantity"
                    aria-label={`Line ${i + 1}: quantity`}
                    inputMode="numeric"
                    defaultValue={line.quantity}
                  />
                  <Input
                    name="lineUnitPrice"
                    aria-label={`Line ${i + 1}: unit price`}
                    inputMode="decimal"
                    defaultValue={line.unitPrice}
                  />
                </div>
              ))}
            </fieldset>
          </div>
        );
      }}
    </FormDialog>
  );
}

/** An unpaid invoice that has been paid, on the day the money came. */
export function RecordInvoicePaymentDialog({
  invoiceNumber,
  today,
  action,
}: {
  invoiceNumber: string;
  today: string;
  action: Action;
}) {
  return (
    <FormDialog
      trigger="Record payment"
      triggerSize="sm"
      triggerLabel={`Record payment of ${invoiceNumber}`}
      title={`Record payment of ${invoiceNumber}`}
      submitLabel="Record payment"
      action={action}
    >
      {(state) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Paid on" error={state.fieldErrors?.paidOn}>
            {(p) => (
              <DateInput
                {...p}
                name="paidOn"
                max={today}
                defaultValue={state.values?.paidOn ?? today}
                required
              />
            )}
          </Field>
          <Field
            label="Reference"
            description="Bank, Mobile Money or cheque."
            error={state.fieldErrors?.reference}
          >
            {(p) => (
              <Input {...p} name="reference" maxLength={60} defaultValue={state.values?.reference} required />
            )}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

/** Chosen from an unpaid invoice's "⋯" menu. */
export function VoidInvoiceDialog({ invoiceNumber, action }: { invoiceNumber: string; action: Action }) {
  return (
    <FormDialog
      trigger="Void"
      triggerSize="sm"
      triggerVariant="ghost"
      triggerLabel={`Void ${invoiceNumber}`}
      title={`Void ${invoiceNumber}?`}
      description="It stays on record, marked void. This cannot be undone."
      submitLabel="Void invoice"
      danger
      action={action}
    >
      {(state) => (
        <Field label="Reason" error={state.fieldErrors?.reason}>
          {(p) => <Input {...p} name="reason" maxLength={200} defaultValue={state.values?.reason} required />}
        </Field>
      )}
    </FormDialog>
  );
}

/** Sets the school's plan from one of EduBridge's plans (SUB-01): modules, limits, and price in its currency. */
export function ApplyPresetForm({
  action,
  presets,
  current,
}: {
  action: Action;
  presets: { id: string; name: string }[];
  current: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  return (
    <form action={formAction} className="space-y-3" noValidate>
      <Message state={state} />
      <div className="flex flex-wrap items-start gap-2">
        <Field label="Set from a plan" error={state.fieldErrors?.presetId} className="min-w-56">
          {(p) => (
            <Select {...p} name="presetId" defaultValue={current ?? ""}>
              <option value="" disabled>
                Choose a plan
              </option>
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Button type="submit" variant="secondary" className={besideField} pending={pending}>
          Set plan
        </Button>
      </div>
    </form>
  );
}

/** Extra SMS for this month, charged on the school's next invoice. */
export function SmsTopUpDialog({ action, currency }: { action: Action; currency: string }) {
  return (
    <FormDialog
      trigger="Add SMS"
      triggerSize="sm"
      title="Add SMS this month"
      description="Available at once; charged on the next invoice."
      submitLabel="Add SMS"
      action={action}
    >
      {(state) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Messages" error={state.fieldErrors?.messages}>
            {(p) => (
              <Input
                {...p}
                name="messages"
                type="number"
                inputMode="numeric"
                min={1}
                defaultValue={state.values?.messages ?? "500"}
                required
              />
            )}
          </Field>
          <Field label={`Price (${currencySymbol(currency)})`} error={state.fieldErrors?.price}>
            {(p) => (
              <Input {...p} name="price" inputMode="decimal" defaultValue={state.values?.price} required />
            )}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

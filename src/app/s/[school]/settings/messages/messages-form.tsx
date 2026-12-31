"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import type { FormState } from "@/web/forms";
import { currencySymbol } from "@/lib/money";
import { FormMessage } from "@/components/ui/toast";
import { SettingRow, SettingRows } from "@/components/ui/layout";

/** SMS the school sends on its own: payment receipts and automatic fee reminders. Each SMS is charged. */
export function MessageSettingsForm({
  currency,
  action,
  defaults,
  example,
  smsPrice,
}: {
  /** The school's currency (ISO 4217). */
  currency: string;
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  defaults: {
    paymentReceiptSms: boolean;
    autoRemindersEnabled: boolean;
    autoReminderIntervalDays: number;
    autoReminderMin: string;
  };
  /** An example receipt SMS. */
  example: string;
  smsPrice: string | null;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  const checked = (name: "paymentReceiptSms" | "autoRemindersEnabled") =>
    v ? v[name] === "on" : defaults[name];
  return (
    <form action={formAction} noValidate>
      <SettingRows>
        <SettingRow title="Payment receipts">
          <label className="flex items-start gap-3 text-base text-ink">
            <input
              type="checkbox"
              name="paymentReceiptSms"
              defaultChecked={checked("paymentReceiptSms")}
              className="mt-1 size-4 accent-accent"
            />
            <span>
              Text a receipt for each payment
              <span className="block text-sm text-ink-3">To the student&apos;s primary contact.</span>
            </span>
          </label>
          <figure className="rounded-lg bg-subtle px-4 py-3">
            <figcaption className="mb-1 text-sm text-ink-3">The message, for example</figcaption>
            <p className="text-base text-ink">{example}</p>
          </figure>
        </SettingRow>
        <SettingRow title="Fee reminders" description="After 9:00, up to 200 a day.">
          <label className="flex items-start gap-3 text-base text-ink">
            <input
              type="checkbox"
              name="autoRemindersEnabled"
              defaultChecked={checked("autoRemindersEnabled")}
              className="mt-1 size-4 accent-accent"
            />
            <span>
              Remind families who owe
              <span className="block text-sm text-ink-3">A reminder from staff restarts the interval.</span>
            </span>
          </label>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Every (days)" error={errors.autoReminderIntervalDays}>
              {(p) => (
                <Input
                  {...p}
                  name="autoReminderIntervalDays"
                  type="number"
                  inputMode="numeric"
                  min={7}
                  max={90}
                  defaultValue={v?.autoReminderIntervalDays ?? defaults.autoReminderIntervalDays}
                />
              )}
            </Field>
            <Field label={`Owing at least (${currencySymbol(currency)})`} error={errors.autoReminderMin}>
              {(p) => (
                <Input
                  {...p}
                  name="autoReminderMin"
                  inputMode="decimal"
                  defaultValue={v?.autoReminderMin ?? defaults.autoReminderMin}
                />
              )}
            </Field>
          </div>
        </SettingRow>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-5 sm:px-6">
          <Button type="submit" variant="secondary" pending={pending}>
            Save
          </Button>
          <p className="text-sm text-ink-3">
            Each SMS is charged to the school{smsPrice ? ` (${smsPrice} each)` : ""} and counts towards your
            plan.
          </p>
          {state.status !== "idle" && state.message && (
            <div className="w-full">
              <FormMessage state={state} />
            </div>
          )}
        </div>
      </SettingRows>
    </form>
  );
}

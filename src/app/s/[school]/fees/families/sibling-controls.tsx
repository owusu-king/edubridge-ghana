"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { FIRST_CHILD_LABELS, FIRST_CHILD_RULES } from "@/lib/siblings";
import type { FormState } from "@/web/forms";
import { FormMessage } from "@/components/ui/toast";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export interface SiblingRuleDefaults {
  firstChild: string;
  secondPercent: string;
  laterPercent: string;
  feeItemId: string;
}

/** The school's sibling discount: who counts as first, and the discount for the second and later children. */
export function SiblingRuleForm({
  action,
  defaults,
  feeItems,
}: {
  action: Action;
  defaults: SiblingRuleDefaults;
  feeItems: { id: string; name: string }[];
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" } as FormState);
  const errors = state.fieldErrors ?? {};
  const v = state.values;
  return (
    <form action={formAction} className="space-y-5" noValidate>
      {state.status !== "idle" && state.message && <FormMessage state={state} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Pays in full" description="Who counts as the first child." error={errors.firstChild}>
          {(p) => (
            // Named paysInFull, not firstChild: a form exposes its controls as properties by name, and that
            // one would hide form.firstChild, which React reads while hydrating (form-field-names.test.ts).
            <Select {...p} name="paysInFull" defaultValue={v?.paysInFull ?? defaults.firstChild}>
              {FIRST_CHILD_RULES.map((r) => (
                <option key={r} value={r}>
                  {FIRST_CHILD_LABELS[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Applies to" error={errors.feeItemId}>
          {(p) => (
            <Select {...p} name="feeItemId" defaultValue={v?.feeItemId ?? defaults.feeItemId}>
              <option value="">Every fee item</option>
              {feeItems.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Second child's discount (%)" description="Empty for none." error={errors.secondPercent}>
          {(p) => (
            <Input
              {...p}
              name="secondPercent"
              inputMode="decimal"
              defaultValue={v?.secondPercent ?? defaults.secondPercent}
            />
          )}
        </Field>
        <Field
          label="Third and later (%)"
          description="Empty: same as the second."
          error={errors.laterPercent}
        >
          {(p) => (
            <Input
              {...p}
              name="laterPercent"
              inputMode="decimal"
              defaultValue={v?.laterPercent ?? defaults.laterPercent}
            />
          )}
        </Field>
      </div>
      <div className="flex justify-end">
        <Button type="submit" variant="secondary" pending={pending}>
          Save rule
        </Button>
      </div>
    </form>
  );
}

export function ApplySiblingDiscounts({
  action,
  added,
  replaced,
  ended,
}: {
  action: Action;
  added: number;
  replaced: number;
  ended: number;
}) {
  return (
    <FormDialog
      trigger="Apply to this term"
      triggerVariant="primary"
      title="Apply sibling discounts?"
      description={`${added} added, ${replaced} changed, ${ended} ended. Discounts added by hand stay. Existing charges change only at the next billing.`}
      submitLabel="Apply rule"
      action={action}
    />
  );
}

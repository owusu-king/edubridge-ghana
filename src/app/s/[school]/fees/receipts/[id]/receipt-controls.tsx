"use client";

import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { RowMenu } from "@/components/ui/row-menu";
import type { FormState } from "@/web/forms";

export function PrintButton() {
  return (
    <Button variant="secondary" onClick={() => window.print()}>
      <Printer aria-hidden="true" />
      Print
    </Button>
  );
}

/** The receipt's "⋯" menu: voiding is rare and cannot be undone, so it is not a button beside Print. */
export function ReceiptMenu({
  action,
  receiptNumber,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  receiptNumber: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <RowMenu
        size="md"
        label={`More actions for receipt ${receiptNumber}`}
        items={[{ label: "Void receipt", danger: true, onSelect: () => setOpen(true) }]}
      />
      <FormDialog
        trigger={null}
        open={open}
        onOpenChange={setOpen}
        title={`Void receipt ${receiptNumber}?`}
        description="Removes the payment from the student's account. The receipt keeps its number, marked void."
        submitLabel="Void receipt"
        danger
        action={action}
      >
        {(state) => (
          <Field
            label="Reason"
            description="Shown on the receipt and audit log."
            error={state.fieldErrors?.reason}
          >
            {(p) => (
              <Input {...p} name="reason" defaultValue={state.values?.reason} required maxLength={120} />
            )}
          </Field>
        )}
      </FormDialog>
    </>
  );
}

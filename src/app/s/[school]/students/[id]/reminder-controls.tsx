"use client";

import { FormDialog } from "@/components/ui/form-dialog";
import type { FormState } from "@/web/forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** Confirms before sending: each reminder is an SMS the school pays for. */
export function SmsReminderDialog({
  action,
  contactName,
  phone,
  preview,
  open,
  onOpenChange,
}: {
  action: Action;
  contactName: string;
  phone: string;
  preview: string;
  /** Opened from the Remind menu (fee-actions.tsx). */
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <FormDialog
      trigger={null}
      open={open}
      onOpenChange={onOpenChange}
      title="Send an SMS reminder?"
      description={`To ${contactName}, ${phone}. One a day at most.`}
      submitLabel="Send reminder"
      action={action}
    >
      {() => (
        <figure className="rounded-lg border border-line bg-subtle px-4 py-3">
          <figcaption className="mb-1 text-sm text-ink-3">They will receive</figcaption>
          <p className="text-base break-words text-ink">{preview}</p>
          <p className="mt-2 text-sm text-ink-3">
            The link shows the balance without signing in, for 7 days.
          </p>
        </figure>
      )}
    </FormDialog>
  );
}

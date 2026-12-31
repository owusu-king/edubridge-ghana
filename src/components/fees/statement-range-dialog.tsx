"use client";

import { useId } from "react";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/ui/date-field";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";

/** The choice of dates for a statement (`StatementRangeForm`) in a dialog, for a menu that holds the other statements (the student's page). */
export function StatementRangeDialog({
  href,
  today,
  open,
  onOpenChange,
}: {
  href: string;
  today: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Statement for a period"
      footer={
        <>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" form={id}>
            Download
          </Button>
        </>
      }
    >
      <form id={id} action={href} method="get" target="_blank" className="grid gap-4 sm:grid-cols-2">
        <Field label="From">{(p) => <DateInput {...p} name="from" max={today} required />}</Field>
        <Field label="To">
          {(p) => <DateInput {...p} name="to" max={today} defaultValue={today} required />}
        </Field>
      </form>
    </Dialog>
  );
}

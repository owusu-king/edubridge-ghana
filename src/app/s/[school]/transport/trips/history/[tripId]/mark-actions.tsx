"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TimeInput } from "@/components/ui/date-field";
import { Field, Input, Select } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { RowButtons, RowMenu } from "@/components/ui/row-menu";
import { MARK_CANCEL_REASONS, MARK_CANCEL_REASON_LABELS } from "@/lib/transport";
import type { FormState } from "@/web/forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** What the office can put right about one mark: when the child got off, who a typed name was, or a mistake. */
export function MarkActions({
  name,
  matched,
  off,
  students,
  cancel,
  left,
  match,
}: {
  name: string;
  matched: boolean;
  off: boolean;
  students: { id: string; name: string; className: string }[];
  cancel: Action;
  left: Action;
  match: Action;
}) {
  const [open, setOpen] = useState<"cancel" | "left" | "match" | null>(null);
  const dialog = (which: "cancel" | "left" | "match") => ({
    trigger: null,
    open: open === which,
    onOpenChange: (next: boolean) => setOpen(next ? which : null),
  });
  const classes = [...new Set(students.map((s) => s.className))];
  return (
    <>
      <RowButtons>
        {!off ? (
          <Button
            size="sm"
            variant="secondary"
            aria-label={`${name} got off`}
            onClick={() => setOpen("left")}
          >
            Got off
          </Button>
        ) : (
          !matched && (
            <Button
              size="sm"
              variant="secondary"
              aria-label={`Match ${name}`}
              onClick={() => setOpen("match")}
            >
              Match
            </Button>
          )
        )}
        <RowMenu
          label={`More for ${name}`}
          items={[
            ...(!off && !matched ? [{ label: "Match to a student", onSelect: () => setOpen("match") }] : []),
            { label: "Cancel this mark", onSelect: () => setOpen("cancel"), danger: true },
          ]}
        />
      </RowButtons>

      <FormDialog
        {...dialog("left")}
        title={`When did ${name} get off?`}
        description="Ask the staff or driver. Saved with your name."
        submitLabel="Save"
        action={left}
      >
        {(state) => (
          <Field label="Time" error={state.fieldErrors?.time} className="w-40">
            {(p) => <TimeInput {...p} name="time" defaultValue={state.values?.time ?? ""} required />}
          </Field>
        )}
      </FormDialog>

      <FormDialog
        {...dialog("match")}
        title={`Which student is “${name}”?`}
        description="Can be done once. The typed name is kept."
        submitLabel="Match"
        action={match}
      >
        {(state) => (
          <Field label="Student" error={state.fieldErrors?.studentId}>
            {(p) => (
              <Select {...p} name="studentId" defaultValue={state.values?.studentId ?? ""} required>
                <option value="" disabled>
                  Choose a student
                </option>
                {classes.map((c) => (
                  <optgroup key={c} label={c}>
                    {students
                      .filter((s) => s.className === c)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </Select>
            )}
          </Field>
        )}
      </FormDialog>

      <FormDialog
        {...dialog("cancel")}
        title={`Cancel ${name}'s mark`}
        description="Kept with your name and reason, but no longer counted."
        submitLabel="Cancel the mark"
        danger
        action={cancel}
      >
        {(state) => (
          <div className="grid gap-5">
            <Field label="Why" error={state.fieldErrors?.reason}>
              {(p) => (
                <Select {...p} name="reason" defaultValue={state.values?.reason ?? "mistake"}>
                  {MARK_CANCEL_REASONS.map((r) => (
                    <option key={r} value={r}>
                      {MARK_CANCEL_REASON_LABELS[r]}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Note" optional error={state.fieldErrors?.note}>
              {(p) => <Input {...p} name="note" maxLength={200} defaultValue={state.values?.note ?? ""} />}
            </Field>
          </div>
        )}
      </FormDialog>
    </>
  );
}

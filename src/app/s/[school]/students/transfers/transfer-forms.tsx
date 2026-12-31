"use client";

import { useState } from "react";
import { DateInput } from "@/components/ui/date-field";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { RowMenu } from "@/components/ui/row-menu";
import type { FormState } from "@/web/forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;
interface Option {
  id: string;
  name: string;
}

/** The receiving school asks another school for a child's records. */
export function RequestTransferDialog({ action, schools }: { action: Action; schools: Option[] }) {
  return (
    <FormDialog
      trigger="Request records"
      triggerVariant="primary"
      title="Request a child's records"
      description="The family confirms in the parent view, using the phone number the other school has; then that school decides. You learn whether the child was found only then."
      submitLabel="Send request"
      action={action}
    >
      {(state) => {
        const e = state.fieldErrors ?? {};
        const v = state.values;
        return (
          <div className="space-y-5">
            <Field label="Current school" error={e.fromSchoolId}>
              {(p) => (
                <Select {...p} name="fromSchoolId" defaultValue={v?.fromSchoolId ?? ""} required>
                  <option value="" disabled>
                    Choose a school
                  </option>
                  {schools.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Child's first name" error={e.firstName}>
                {(p) => <Input {...p} name="firstName" maxLength={60} defaultValue={v?.firstName} required />}
              </Field>
              <Field label="Surname" error={e.lastName}>
                {(p) => <Input {...p} name="lastName" maxLength={60} defaultValue={v?.lastName} required />}
              </Field>
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field label="Date of birth" optional error={e.dateOfBirth}>
                {(p) => <DateInput birthday {...p} name="dateOfBirth" defaultValue={v?.dateOfBirth} />}
              </Field>
              <Field label="Guardian's mobile number" error={e.guardianPhone}>
                {(p) => (
                  <Input
                    {...p}
                    name="guardianPhone"
                    inputMode="tel"
                    defaultValue={v?.guardianPhone}
                    required
                  />
                )}
              </Field>
            </div>
          </div>
        );
      }}
    </FormDialog>
  );
}

export function ApproveTransferDialog({
  action,
  child,
  balance,
}: {
  action: Action;
  child: string;
  balance: string | null;
}) {
  return (
    <FormDialog
      trigger="Approve"
      triggerSize="sm"
      triggerLabel={`Approve the transfer of ${child}`}
      title={`Approve the transfer of ${child}?`}
      description="The new school receives a signed record: classes, published report cards, attendance and guardians. The student is marked as transferred here and your records stay."
      submitLabel="Approve and send record"
      action={action}
    >
      {() =>
        balance ? (
          <p className="text-base text-ink-2">
            The family owes <strong>{balance}</strong>. It stays on the student&apos;s account.
          </p>
        ) : (
          <p className="text-base text-ink-2">The family owes nothing.</p>
        )
      }
    </FormDialog>
  );
}

export function AcceptTransferDialog({
  action,
  child,
  classes,
}: {
  action: Action;
  child: string;
  classes: Option[];
}) {
  return (
    <FormDialog
      trigger="Enrol"
      triggerSize="sm"
      triggerLabel={`Enrol ${child}`}
      title={`Enrol ${child}`}
      description="EduBridge checks the signature, then adds the child with their guardians, learner ID and past record."
      submitLabel="Enrol"
      action={action}
    >
      {(state) => (
        <Field label="Class this term" optional error={state.fieldErrors?.classId}>
          {(p) => (
            <Select {...p} name="classId" defaultValue={state.values?.classId ?? ""}>
              <option value="">Not yet</option>
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
    </FormDialog>
  );
}

/** Declining a transfer out, or withdrawing a request in: behind the row's "⋯". */
export function EndTransferMenu({
  kind,
  action,
  child,
}: {
  kind: "decline" | "withdraw";
  action: Action;
  child: string;
}) {
  const [open, setOpen] = useState(false);
  const declining = kind === "decline";
  return (
    <>
      <RowMenu
        label={`More actions for ${child}`}
        items={[
          {
            label: declining ? "Decline" : "Withdraw request",
            danger: true,
            onSelect: () => setOpen(true),
          },
        ]}
      />
      <FormDialog
        trigger={null}
        open={open}
        onOpenChange={setOpen}
        title={declining ? `Decline the transfer of ${child}?` : `Withdraw the request for ${child}?`}
        description={
          declining
            ? "The new school sees your reason."
            : "The other school and the family will no longer see it."
        }
        submitLabel={declining ? "Decline" : "Withdraw request"}
        danger
        action={action}
      >
        {(state) =>
          declining && (
            <Field label="Reason" error={state.fieldErrors?.reason}>
              {(p) => (
                <Textarea
                  {...p}
                  name="reason"
                  rows={3}
                  maxLength={300}
                  defaultValue={state.values?.reason}
                  required
                />
              )}
            </Field>
          )
        }
      </FormDialog>
    </>
  );
}

/** Importing a learner record file (from a school on EduBridge or elsewhere). */
export function ImportRecordDialog({ action, classes }: { action: Action; classes: Option[] }) {
  return (
    <FormDialog
      trigger="Import record"
      title="Import a learner record"
      description="Creates a new student from another school's record. Signed records are verified, unsigned ones kept as unverified, and changed files refused."
      submitLabel="Import"
      action={action}
    >
      {(state) => (
        <div className="space-y-5">
          <Field label="Record file (.json)" error={state.fieldErrors?.file}>
            {(p) => <Input {...p} name="file" type="file" accept="application/json,.json" required />}
          </Field>
          <Field label="Class this term" optional error={state.fieldErrors?.classId}>
            {(p) => (
              <Select {...p} name="classId" defaultValue="">
                <option value="">Not yet</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        </div>
      )}
    </FormDialog>
  );
}

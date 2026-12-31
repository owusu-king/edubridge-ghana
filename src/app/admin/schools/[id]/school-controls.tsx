"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import type { FormState } from "@/web/forms";
import type { InviteResult } from "../../actions";
import { InviteLinkPanel } from "@/components/ui/invite-link";
import { FormMessage } from "@/components/ui/toast";

type Action<T = undefined> = (prev: FormState<T>, formData: FormData) => Promise<FormState<T>>;

function Message({ state }: { state: FormState<unknown> }) {
  if (state.status === "idle" || !state.message) return null;
  return <FormMessage state={state} />;
}

/** Chosen from the "⋯" beside the school's name. */
export function SuspendSchoolDialog({ action, schoolName }: { action: Action; schoolName: string }) {
  return (
    <FormDialog
      trigger="Suspend school"
      title={`Suspend ${schoolName}?`}
      description="Everyone at this school loses access at once. No data is deleted; you can reactivate it."
      submitLabel="Suspend school"
      danger
      action={action}
    />
  );
}

export function ReactivateSchoolDialog({ action, schoolName }: { action: Action; schoolName: string }) {
  return (
    <FormDialog
      trigger="Reactivate school"
      triggerVariant="primary"
      title={`Reactivate ${schoolName}?`}
      description="Members regain access immediately."
      submitLabel="Reactivate school"
      action={action}
    />
  );
}

export function ReissueInvitationForm({
  action,
  defaultEmail,
}: {
  action: Action<InviteResult>;
  defaultEmail: string;
}) {
  const [state, formAction, pending] = useActionState(action, { status: "idle" });
  return (
    <div className="space-y-4">
      {state.status === "success" && state.data ? (
        <InviteLinkPanel result={state.data} />
      ) : (
        state.status === "error" && !state.fieldErrors && <Message state={state} />
      )}
      <form action={formAction} className="flex flex-col gap-3 sm:flex-row sm:items-start" noValidate>
        <Field label="Proprietor's email" error={state.fieldErrors?.email} className="flex-1">
          {(p) => (
            <Input
              {...p}
              name="email"
              type="email"
              defaultValue={state.values?.email ?? defaultEmail}
              required
              autoComplete="off"
            />
          )}
        </Field>
        <Button type="submit" variant="secondary" pending={pending} className="sm:mt-6.5">
          New proprietor link
        </Button>
      </form>
    </div>
  );
}

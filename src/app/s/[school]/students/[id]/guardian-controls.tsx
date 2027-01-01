"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { RowButtons, RowMenu, useRowAction, type RowMenuItem } from "@/components/ui/row-menu";
import { GuardianFlagsDialog } from "./profile-controls";
import { FormDialog } from "@/components/ui/form-dialog";
import type { FormState } from "@/web/forms";
import { GuardianFields } from "../student-forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export function AddGuardianDialog({ action }: { action: Action }) {
  return (
    <FormDialog
      trigger={
        <>
          <Plus aria-hidden="true" />
          Add guardian
        </>
      }
      triggerVariant="ghost"
      triggerSize="sm"
      title="Add guardian"
      description="A phone number already on file links to that guardian."
      submitLabel="Add guardian"
      action={action}
    >
      {(state) => (
        <>
          <GuardianFields state={state} withEmail />
          <label className="flex items-center gap-2.5 text-base text-ink">
            <input
              type="checkbox"
              name="isPrimary"
              className="size-4 accent-accent dark:accent-ink"
              defaultChecked={state.values?.isPrimary === "on"}
            />
            Primary contact
          </label>
        </>
      )}
    </FormDialog>
  );
}

export function EditGuardianDialog({
  action,
  guardian,
}: {
  action: Action;
  guardian: { fullName: string; phone: string | null; email: string | null };
}) {
  return (
    <FormDialog
      trigger="Edit"
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Edit ${guardian.fullName}`}
      title={`Edit ${guardian.fullName}`}
      description="Changes apply to all this guardian's children here."
      submitLabel="Save"
      action={action}
    >
      {(state) => <GuardianFields state={state} defaults={guardian} withRelationship={false} withEmail />}
    </FormDialog>
  );
}

export function MakePrimaryButton({
  open,
  onOpenChange,
  action,
  name,
}: {
  action: Action;
  name: string; /** Opened from a row's "⋯" menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <FormDialog
      trigger={open === undefined ? "Make primary" : null}
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Make ${name} the primary contact`}
      title={`Make ${name} the primary contact?`}
      description="They will get reminders and messages about this student."
      submitLabel="Make primary"
      action={action}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

export function RemoveGuardianButton({
  open,
  onOpenChange,
  action,
  name,
}: {
  action: Action;
  name: string; /** Opened from a row's "⋯" menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <FormDialog
      trigger={open === undefined ? "Remove" : null}
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Remove ${name}`}
      title={`Remove ${name} from this student?`}
      description="They stay linked to their other children."
      submitLabel="Remove"
      danger
      action={action}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

export function ParentAccessButton({
  open,
  onOpenChange,
  action,
  name,
  blocked,
}: {
  action: Action;
  name: string;
  blocked: boolean;
  /** Opened from a row's "⋯" menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return blocked ? (
    <FormDialog
      trigger={open === undefined ? "Allow parent view" : null}
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Allow ${name} to use the parent view`}
      title={`Allow ${name} to use the parent view again?`}
      description="They can sign in with an SMS code and see the fees of all their children here."
      submitLabel="Allow"
      action={action}
      open={open}
      onOpenChange={onOpenChange}
    />
  ) : (
    <FormDialog
      trigger={open === undefined ? "Block parent view" : null}
      triggerVariant="ghost"
      triggerSize="sm"
      triggerLabel={`Block ${name} from the parent view`}
      title={`Block ${name} from the parent view?`}
      description="They lose access to this school for all their children, and links in past fee reminders stop working. Messages still reach them."
      submitLabel="Block"
      danger
      action={action}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}

type Bare = (prev: FormState) => Promise<FormState>;

/**
 * A guardian's actions on the student's page (2026-12-01): Edit beside them, and the rest in a "⋯" menu. Six
 * buttons wrapped over several lines in the narrow column.
 */
export function GuardianActions({
  name,
  edit,
  makePrimary,
  roles,
  remove,
  invite,
  parentAccess,
}: {
  name: string;
  edit?: { action: Action; guardian: { fullName: string; phone: string | null; email: string | null } };
  makePrimary?: Action;
  roles?: { action: Action; flags: Parameters<typeof GuardianFlagsDialog>[0]["flags"] };
  remove?: Action;
  invite?: { action: Bare; label: string };
  parentAccess?: { action: Action; blocked: boolean };
}) {
  const [dialog, setDialog] = useState<"primary" | "roles" | "remove" | "access" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const noop: Bare = async (prev) => prev;
  const inviting = useRowAction(invite?.action ?? noop);
  const items: RowMenuItem[] = [
    ...(makePrimary ? [{ label: "Make primary contact", onSelect: () => setDialog("primary") }] : []),
    ...(roles ? [{ label: "Roles for this child", onSelect: () => setDialog("roles") }] : []),
    ...(invite ? [{ label: invite.label, onSelect: inviting.run }] : []),
    ...(parentAccess
      ? [
          {
            label: parentAccess.blocked ? "Allow parent view" : "Block parent view",
            danger: !parentAccess.blocked,
            onSelect: () => setDialog("access"),
          },
        ]
      : []),
    ...(remove
      ? [{ label: "Remove from this student", danger: true, onSelect: () => setDialog("remove") }]
      : []),
  ];
  return (
    <RowButtons className="justify-start">
      {edit && <EditGuardianDialog action={edit.action} guardian={edit.guardian} />}
      <RowMenu label={`More actions for ${name}`} items={items} />
      {inviting.feedback}
      {makePrimary && (
        <MakePrimaryButton
          action={makePrimary}
          name={name}
          open={dialog === "primary"}
          onOpenChange={close}
        />
      )}
      {roles && (
        <GuardianFlagsDialog
          action={roles.action}
          name={name}
          flags={roles.flags}
          open={dialog === "roles"}
          onOpenChange={close}
        />
      )}
      {remove && (
        <RemoveGuardianButton action={remove} name={name} open={dialog === "remove"} onOpenChange={close} />
      )}
      {parentAccess && (
        <ParentAccessButton
          action={parentAccess.action}
          name={name}
          blocked={parentAccess.blocked}
          open={dialog === "access"}
          onOpenChange={close}
        />
      )}
    </RowButtons>
  );
}

"use client";

import { useActionState, useState } from "react";
import { StatusText } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { RowMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import type { FormState } from "@/web/forms";
import { FormError } from "@/components/ui/toast";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

export interface CampusRow {
  id: string;
  name: string;
  status: "active" | "archived";
  createdLabel: string;
  rename: Action;
  toggle: Action;
}

const initial: FormState = { status: "idle" };

export function AddCampusDialog({ action }: { action: Action }) {
  return (
    <FormDialog
      trigger="Add campus"
      triggerVariant="primary"
      title="Add a campus"
      submitLabel="Add campus"
      action={action}
    >
      {(state) => (
        <Field label="Campus name" description="Such as East Legon." error={state.fieldErrors?.name}>
          {(p) => <Input {...p} name="name" defaultValue={state.values?.name} required maxLength={80} />}
        </Field>
      )}
    </FormDialog>
  );
}

function RenameDialog({
  campus,
  open,
  onOpenChange,
}: {
  campus: CampusRow;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await campus.rename(prev, formData);
    if (result.status === "success") onOpenChange(false);
    return result;
  }, initial);
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Rename campus">
      <form action={formAction} className="space-y-5" noValidate>
        <FormError state={state} />
        <Field label="Campus name" error={state.fieldErrors?.name}>
          {(props) => (
            <Input
              {...props}
              name="name"
              defaultValue={state.values?.name ?? campus.name}
              required
              maxLength={80}
              autoFocus
            />
          )}
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" pending={pending}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

function StatusDialog({
  campus,
  open,
  onOpenChange,
}: {
  campus: CampusRow;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState<FormState, FormData>(async (prev, formData) => {
    const result = await campus.toggle(prev, formData);
    if (result.status === "success") onOpenChange(false);
    return result;
  }, initial);
  const archiving = campus.status === "active";
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={archiving ? `Archive ${campus.name}?` : `Restore ${campus.name}?`}
      description={
        archiving
          ? "Hidden from daily work and not counted in your plan. Nothing is deleted; you can restore it."
          : "Active again and counted in your plan."
      }
    >
      <form action={formAction} className="space-y-5">
        <FormError state={state} />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" variant={archiving ? "danger" : "primary"} pending={pending}>
            {archiving ? "Archive campus" : "Restore campus"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CampusTable({ campuses }: { campuses: CampusRow[] }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [toggling, setToggling] = useState<string | null>(null);
  return (
    <TableFrame>
      <Table>
        <caption className="sr-only">Campuses</caption>
        <THead>
          <tr>
            <TH>Campus</TH>
            <TH>Status</TH>
            <TH className="hidden sm:table-cell">Added</TH>
            <TH>
              <span className="sr-only">Actions</span>
            </TH>
          </tr>
        </THead>
        <TBody>
          {campuses.map((campus) => (
            <TR key={campus.id}>
              <TD className="font-medium text-ink">{campus.name}</TD>
              <TD>
                {campus.status === "active" ? (
                  <StatusText tone="positive">Active</StatusText>
                ) : (
                  <StatusText tone="neutral">Archived</StatusText>
                )}
              </TD>
              <TD className="hidden sm:table-cell">{campus.createdLabel}</TD>
              <TD className="w-px py-1.5 text-right">
                <RowMenu
                  label={`More actions for ${campus.name}`}
                  items={[
                    { label: "Rename", onSelect: () => setRenaming(campus.id) },
                    {
                      label: campus.status === "active" ? "Archive" : "Restore",
                      danger: campus.status === "active",
                      onSelect: () => setToggling(campus.id),
                    },
                  ]}
                />
                {renaming === campus.id && (
                  <RenameDialog campus={campus} open onOpenChange={(o) => !o && setRenaming(null)} />
                )}
                {toggling === campus.id && (
                  <StatusDialog campus={campus} open onOpenChange={(o) => !o && setToggling(null)} />
                )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableFrame>
  );
}

"use client";

import { useState } from "react";
import { RowMenu, type RowMenuItem } from "@/components/ui/row-menu";
import type { FormState } from "@/web/forms";
import type { StudentStatus } from "@/lib/students";
import { ChangeClassDialog, StatusDialog, type ClassOption } from "../student-forms";

type Action = (prev: FormState, formData: FormData) => Promise<FormState>;

/** The student's less frequent changes, behind the "⋯" beside Edit: their class this term and their status. */
export function StudentActions({
  name,
  status,
  changeStatus,
  changeClass,
}: {
  name: string;
  status: StudentStatus;
  changeStatus: Action;
  /** Left out when the student is not active or the school has no classes. */
  changeClass?: { action: Action; classes: ClassOption[]; currentClassId?: string };
}) {
  const [dialog, setDialog] = useState<"class" | "status" | null>(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };
  const items: RowMenuItem[] = [
    ...(changeClass
      ? [
          {
            label: changeClass.currentClassId ? "Change class" : "Place in a class",
            onSelect: () => setDialog("class"),
          },
        ]
      : []),
    {
      label: status === "active" ? "Change status" : "Reactivate or change status",
      onSelect: () => setDialog("status"),
    },
  ];
  return (
    <>
      <RowMenu label={`More actions for ${name}`} items={items} size="md" />
      {changeClass && <ChangeClassDialog {...changeClass} open={dialog === "class"} onOpenChange={close} />}
      <StatusDialog
        action={changeStatus}
        status={status}
        name={name}
        open={dialog === "status"}
        onOpenChange={close}
      />
    </>
  );
}

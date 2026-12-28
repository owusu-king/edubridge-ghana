"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/field";
import { FormDialog } from "@/components/ui/form-dialog";
import { toast } from "@/components/ui/toast";
import { CARD_BLOCK_REASONS, CARD_BLOCK_REASON_LABELS } from "@/lib/cards";
import type { FormState } from "@/web/forms";

const LAYOUTS = [
  {
    value: "bank",
    label: "For a card printer or print shop",
    description: "Bank-card size, a front and a back page for each card, with 3 mm of bleed.",
  },
  {
    value: "a4",
    label: "On A4 paper at school",
    description: "Five cards a sheet, printed on one side. Cut out, fold down the middle and laminate.",
  },
] as const;

function Choice({
  name,
  value,
  label,
  description,
  defaultChecked,
}: {
  name: string;
  value: string;
  label: string;
  description?: string;
  defaultChecked: boolean;
}) {
  return (
    <label className="flex items-start gap-3 text-base text-ink">
      <input
        type="radio"
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        className="mt-1 size-4 accent-accent"
      />
      <span>
        {label}
        {description && <span className="block text-sm text-ink-3">{description}</span>}
      </span>
    </label>
  );
}

/**
 * Makes the print file and downloads it (SID-02). Fetched rather than a plain form, so a refusal or a lost
 * connection is explained here and the page shows the cards as printed afterwards.
 */
export function PrintCards({
  url,
  target,
  title,
  counts,
  variant = "secondary",
  size = "md",
}: {
  url: string;
  target: { classId: string } | { studentId: string };
  title: string;
  /** For a class: how many cards are new, and how many work in all. One student's card is always printed. */
  counts?: { fresh: number; all: number };
  variant?: "primary" | "secondary";
  size?: "sm" | "md";
}) {
  const router = useRouter();
  const formId = useId();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = new FormData(event.currentTarget);
    for (const [key, value] of Object.entries(target)) body.set(key, value);
    if (!counts) body.set("which", "all");
    setPending(true);
    setError(null);
    try {
      const response = await fetch(url, { method: "POST", body });
      if (!response.ok || response.headers.get("Content-Type") !== "application/pdf") {
        setError(
          response.status === 409 || response.status === 400
            ? await response.text()
            : "The file could not be made. Reload the page and try again.",
        );
        return;
      }
      const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = name ?? "id-cards.pdf";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
      setOpen(false);
      const bare = Number(response.headers.get("X-Cards-Without-Photo") ?? 0);
      toast(
        bare > 0
          ? `The print file is in your downloads. ${bare} ${bare === 1 ? "card has" : "cards have"} an empty photo box.`
          : "The print file is in your downloads.",
      );
      router.refresh();
    } catch {
      setError("EduBridge could not be reached. Check the connection and try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        Print
      </Button>
      {open && (
        <Dialog
          open
          onOpenChange={setOpen}
          title={title}
          footer={
            <>
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" form={formId} variant="primary" pending={pending}>
                Download
              </Button>
            </>
          }
        >
          <form id={formId} onSubmit={onSubmit} className="space-y-5">
            {error && <Alert tone="critical">{error}</Alert>}
            {counts && (
              <fieldset className="space-y-2">
                <legend className="mb-1 text-sm font-medium text-ink">Which cards</legend>
                {counts.fresh > 0 && (
                  <Choice
                    name="which"
                    value="new"
                    label={`New cards only (${counts.fresh})`}
                    defaultChecked
                  />
                )}
                <Choice
                  name="which"
                  value="all"
                  label={`Every card in the class (${counts.all})`}
                  defaultChecked={counts.fresh === 0}
                />
              </fieldset>
            )}
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium text-ink">How they will be printed</legend>
              {LAYOUTS.map((l, i) => (
                <Choice key={l.value} name="layout" {...l} defaultChecked={i === 0} />
              ))}
            </fieldset>
          </form>
        </Dialog>
      )}
    </>
  );
}

/** Blocks a lost, damaged or out-of-date card for good, usually issuing a new one with it (SID-04). */
export function BlockCardDialog({
  action,
  student,
  canReplace,
}: {
  action: (prev: FormState, formData: FormData) => Promise<FormState>;
  student: string;
  /** False when the student is no longer at the school. */
  canReplace: boolean;
}) {
  return (
    <FormDialog
      trigger="Block"
      triggerSize="sm"
      triggerLabel={`Block ${student}'s card`}
      title={`Block ${student}'s card`}
      description="The card stops working for good, even if it is found again. To charge for a new one, the Accountant adds a charge to the student's fee account."
      submitLabel="Block card"
      danger
      action={action}
    >
      {(state) => (
        <>
          <Field label="Why" error={state.fieldErrors?.reason}>
            {(p) => (
              <Select {...p} name="reason" defaultValue={state.values?.reason ?? "lost"}>
                {CARD_BLOCK_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {CARD_BLOCK_REASON_LABELS[r]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Note" optional error={state.fieldErrors?.note}>
            {(p) => <Input {...p} name="note" maxLength={200} defaultValue={state.values?.note} />}
          </Field>
          {canReplace && (
            <label className="flex items-center gap-3 text-base text-ink">
              <input
                type="checkbox"
                name="replace"
                defaultChecked={state.values ? state.values.replace === "on" : true}
                className="size-4 accent-accent"
              />
              Issue a new card
            </label>
          )}
        </>
      )}
    </FormDialog>
  );
}

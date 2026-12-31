"use client";

import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "./button";
import { Dialog } from "./dialog";
import { FormError, toast } from "./toast";
import { useFormAction } from "./use-form-action";
import type { FormState } from "@/web/forms";

/** A server action for the dialog's form; `T` is any data it returns with its result (e.g. what to confirm). */
type Action<T> = (prev: FormState<T>, formData: FormData) => Promise<FormState<T>>;

/**
 * Set around a dialog chosen from a "⋯" menu (`RowActionMenu`): the dialog is then open at once, without its own button,
 * and closing it runs this.
 */
export const DialogFromMenu = createContext<(() => void) | null>(null);

/**
 * A button that opens a dialog containing a form bound to a server action. The dialog closes when the
 * action succeeds; field errors and submitted values come back in `state` for the fields to show.
 */
export function FormDialog<T = undefined>({
  trigger,
  triggerVariant = "secondary",
  triggerSize = "md",
  triggerLabel,
  title,
  description,
  submitLabel,
  danger = false,
  size,
  action,
  defaultOpen = false,
  open: openProp,
  onOpenChange,
  children,
}: {
  /** The button's text; null for a dialog opened from elsewhere (a row's "⋯" menu), with `open`. */
  trigger: ReactNode;
  triggerVariant?: ButtonVariant;
  triggerSize?: ButtonSize;
  /** Accessible name when the trigger text alone is ambiguous (e.g. "Edit" in a table row). */
  triggerLabel?: string;
  title: string;
  description?: string;
  submitLabel: string;
  danger?: boolean;
  size?: "md" | "lg";
  action: Action<T>;
  /** Open on arrival (e.g. a link that asks for this form). */
  defaultOpen?: boolean;
  /** Opened and closed from outside (with `onOpenChange`), e.g. by a row's "⋯" menu. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children?: (state: FormState<T>) => ReactNode;
}) {
  const closeFromMenu = useContext(DialogFromMenu);
  const [openState, setOpenState] = useState(defaultOpen);
  const open = closeFromMenu ? true : (openProp ?? openState);
  const setOpen = (next: boolean) => {
    if (closeFromMenu) return next ? undefined : closeFromMenu();
    if (openProp === undefined) setOpenState(next);
    onOpenChange?.(next);
  };
  return (
    <>
      {trigger !== null && !closeFromMenu && (
        <Button
          // A dialog that ends in a red confirmation is opened by a red-outlined button, unless it is already red
          // (or the page's main action).
          variant={
            danger && (triggerVariant === "secondary" || triggerVariant === "ghost")
              ? "danger-outline"
              : triggerVariant
          }
          size={triggerSize}
          onClick={() => setOpen(true)}
          aria-label={triggerLabel}
        >
          {trigger}
        </Button>
      )}
      {open && (
        <DialogForm
          title={title}
          description={description}
          size={size}
          action={action}
          submitLabel={submitLabel}
          danger={danger}
          onDone={() => setOpen(false)}
        >
          {children}
        </DialogForm>
      )}
    </>
  );
}

/** The dialog and its form; the actions sit in the dialog's footer, tied to the form by its id. */
function DialogForm<T>({
  title,
  description,
  size,
  action,
  submitLabel,
  danger,
  onDone,
  children,
}: {
  title: string;
  description?: string;
  size?: "md" | "lg";
  action: Action<T>;
  submitLabel: string;
  danger: boolean;
  onDone: () => void;
  children?: (state: FormState<T>) => ReactNode;
}) {
  const { state, pending, onSubmit } = useFormAction<T>(async (prev, formData) => {
    const result = await action(prev, formData);
    // The dialog closes on success; its confirmation shows as a toast.
    if (result.status === "success") {
      if (result.message) toast(result.message);
      onDone();
    }
    return result;
  });
  const formId = useId();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onDone()}
      title={title}
      description={description}
      size={size}
      footer={
        <>
          <Button variant="ghost" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" form={formId} variant={danger ? "danger" : "primary"} pending={pending}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} className="space-y-5" noValidate>
        <FormError state={state} />
        {children?.(state)}
      </form>
    </Dialog>
  );
}

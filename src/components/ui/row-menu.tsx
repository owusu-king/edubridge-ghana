"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronDown, Ellipsis } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { FormState } from "@/web/forms";
import { DialogFromMenu } from "./form-dialog";
import { FormError, SuccessToast } from "./toast";
import { buttonStyles } from "./button";
import { menuContent, menuItem, menuItemDanger, useFocusReturn } from "./menu";
import { cn } from "@/lib/cn";

export interface RowMenuItem {
  label: string;
  /** A page to open. */
  href?: Route;
  /** A file to save (a PDF). */
  download?: string;
  /** Another site, opened in its own tab. */
  external?: string;
  /** Something to do, usually opening a dialog. */
  onSelect?: () => void;
  /** Ends, cancels or removes something: shown in red. */
  danger?: boolean;
  /** Not possible now; the label says why. */
  disabled?: boolean;
}

function MenuItems({ items }: { items: RowMenuItem[] }) {
  return items.map((item) => {
    const link = item.href ? (
      <Link href={item.href}>{item.label}</Link>
    ) : item.download ? (
      <a href={item.download}>{item.label}</a>
    ) : item.external ? (
      <a href={item.external} target="_blank" rel="noopener noreferrer">
        {item.label}
      </a>
    ) : null;
    return link ? (
      <DropdownMenu.Item key={item.label} asChild className={menuItem}>
        {link}
      </DropdownMenu.Item>
    ) : (
      <DropdownMenu.Item
        key={item.label}
        disabled={item.disabled}
        className={item.disabled ? cn(menuItem, "text-ink-3") : item.danger ? menuItemDanger : menuItem}
        // Waits for the menu to close, so a dialog keeps the keyboard focus.
        onSelect={() => {
          if (item.onSelect) setTimeout(item.onSelect, 0);
        }}
      >
        {item.label}
      </DropdownMenu.Item>
    );
  });
}

/**
 * Less frequent actions behind one quiet "⋯" button (2026-12-01), so a row shows at most its main action beside it:
 * buttons no longer wrap onto a second line or crowd a phone screen. `size="md"` stands beside a page's buttons.
 */
export function RowMenu({
  label,
  items,
  size = "sm",
}: {
  label: string;
  items: RowMenuItem[];
  size?: "sm" | "md";
}) {
  const focus = useFocusReturn();
  if (items.length === 0) return null;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        {...focus.trigger}
        aria-label={label}
        title="More actions"
        className={buttonStyles(
          size === "md" ? "secondary" : "ghost",
          size,
          "aspect-square px-0! text-ink-2",
        )}
      >
        <Ellipsis aria-hidden="true" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          {...focus.content}
          align="end"
          sideOffset={4}
          className={cn(menuContent, "min-w-48")}
        >
          <MenuItems items={items} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** A few related actions behind one named button: "Statement", "Remind". */
export function ActionMenu({
  label,
  items,
  align = "start",
}: {
  label: string;
  items: RowMenuItem[];
  align?: "start" | "end";
}) {
  const focus = useFocusReturn();
  if (items.length === 0) return null;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger {...focus.trigger} className={buttonStyles("secondary")}>
        {label}
        <ChevronDown aria-hidden="true" className="text-ink-3" />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          {...focus.content}
          align={align}
          sideOffset={6}
          className={cn(menuContent, "min-w-48")}
        >
          <MenuItems items={items} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * A row's buttons: one line from a small tablet up, never wrapping under each other; on a phone they keep their
 * order and stay together under the row's text (the row's own layout puts them there).
 */
export function RowButtons({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("flex shrink-0 items-center justify-end gap-1.5", className)}>{children}</div>;
}

/**
 * An action run from a row's "⋯" menu without a dialog (Renew a loan, Invite a parent): `run` starts it, and
 * `feedback` shows its result as the same toast a button would.
 */
export function useRowAction(action: (prev: FormState) => Promise<FormState>) {
  const [state, dispatch, pending] = useActionState(action, { status: "idle" } as FormState);
  return {
    run: () => startTransition(() => dispatch()),
    pending,
    feedback: (
      <>
        <SuccessToast state={state} />
        <FormError state={state} />
      </>
    ),
  };
}

/** An item of a `RowActionMenu`: something that runs at once, a dialog, a page or a file. */
export type RowActionItem = Pick<RowMenuItem, "label" | "danger" | "download" | "href" | "disabled"> & {
  /** Runs at once; its result shows as a toast. */
  action?: (prev: FormState) => Promise<FormState>;
  /** A `FormDialog`, opened without its own button. */
  dialog?: ReactNode;
};

/**
 * A "⋯" menu built where the page is (it takes actions and dialogs, not functions of its own): Archive runs at once, Edit
 * opens its dialog, a file is saved. `text` makes it a named button ("More") instead of "⋯".
 */
export function RowActionMenu({
  label,
  items,
  size,
  text,
}: {
  label: string;
  items: (RowActionItem | false | null | undefined)[];
  size?: "sm" | "md";
  text?: string;
}) {
  const shown = items.filter((item) => !!item);
  const [open, setOpen] = useState<number | null>(null);
  const [state, run] = useActionState((prev: FormState, index: number) => shown[index]!.action!(prev), {
    status: "idle",
  } as FormState);
  const menu = shown.map(({ action, dialog, ...item }, index) => ({
    ...item,
    onSelect: dialog ? () => setOpen(index) : action && (() => startTransition(() => run(index))),
  }));
  return (
    <>
      {text ? (
        <ActionMenu label={text} items={menu} align="end" />
      ) : (
        <RowMenu label={label} size={size} items={menu} />
      )}
      {open !== null && shown[open]?.dialog && (
        <DialogFromMenu.Provider value={() => setOpen(null)}>{shown[open].dialog}</DialogFromMenu.Provider>
      )}
      <SuccessToast state={state} />
      <FormError state={state} />
    </>
  );
}

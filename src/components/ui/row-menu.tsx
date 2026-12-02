"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Ellipsis } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { startTransition, useActionState, type ReactNode } from "react";
import type { FormState } from "@/web/forms";
import { FormError, SuccessToast } from "./toast";
import { buttonStyles } from "./button";
import { menuContent, menuItem, menuItemDanger, useFocusReturn } from "./menu";
import { cn } from "@/lib/cn";

export interface RowMenuItem {
  label: string;
  /** A page to open. */
  href?: Route;
  /** Something to do, usually opening a dialog. */
  onSelect?: () => void;
  /** Ends, cancels or removes something: shown in red. */
  danger?: boolean;
}

/**
 * A row's less frequent actions behind one quiet "⋯" button (2026-12-01), so a row shows at most its main action
 * beside it: buttons no longer wrap onto a second line or crowd a phone screen. Opening a dialog waits for the menu to
 * close, so the dialog keeps the keyboard focus.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const focus = useFocusReturn();
  if (items.length === 0) return null;
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        {...focus.trigger}
        aria-label={label}
        title="More actions"
        className={buttonStyles("ghost", "sm", "w-8 px-0 text-ink-2")}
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
          {items.map((item) =>
            item.href ? (
              <DropdownMenu.Item key={item.label} asChild className={menuItem}>
                <Link href={item.href}>{item.label}</Link>
              </DropdownMenu.Item>
            ) : (
              <DropdownMenu.Item
                key={item.label}
                className={item.danger ? menuItemDanger : menuItem}
                onSelect={() => {
                  if (item.onSelect) setTimeout(item.onSelect, 0);
                }}
              >
                {item.label}
              </DropdownMenu.Item>
            ),
          )}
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

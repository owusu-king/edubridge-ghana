"use client";

import type { Route } from "next";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { menuContent, menuItem } from "./menu";

export interface SectionView {
  label: string;
  href: Route;
  /** Other pages that belong to this view (detail pages, related screens), matched with everything below them. */
  also?: string[];
}

export interface SectionGroup {
  label: string;
  views: SectionView[];
}

/** Whether `pathname` is this view: its own page exactly, or one of its related pages or anything below them. */
function inView(pathname: string, view: SectionView): boolean {
  return (
    pathname === view.href ||
    (view.also ?? []).some((path) => pathname === path || pathname.startsWith(`${path}/`))
  );
}

const tabStyle = (current: boolean) =>
  cn(
    "inline-flex h-8 shrink-0 items-center gap-1 rounded-md px-2.5 text-base whitespace-nowrap transition-colors outline-none",
    "focus-visible:ring-2 focus-visible:ring-accent/40 data-[state=open]:bg-subtle/60",
    current ? "bg-subtle font-medium text-ink" : "text-ink-2 hover:bg-subtle/60 hover:text-ink",
  );

/** How long the pointer may rest before a tab's pages show, and may be away before they hide (no flicker). */
const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 180;

/**
 * Navigation for a large section (Fees, 2026-12-01): a few tabs, each grouping related pages. A tab's pages show in a
 * small menu when the pointer rests on it, or when it is tapped (touch screens cannot hover) or opened from the
 * keyboard (Enter or Down). Clicking a tab with the mouse opens its first page. The current tab names the current
 * page ("Balances · Owing"), so there is no second row.
 */
export function SectionNav({ label, groups }: { label: string; groups: SectionGroup[] }) {
  const pathname = usePathname();
  const active = groups.find((g) => g.views.some((v) => inView(pathname, v)));
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const later = (next: string | null, ms: number) => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(next), ms);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const tabs = useRef<HTMLElement>(null);
  // On a phone the tabs scroll sideways: bring the current tab into sight (horizontally only).
  useEffect(() => {
    const nav = tabs.current;
    const link = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && link && nav.scrollWidth > nav.clientWidth)
      // The nav is `relative`, so offsetLeft is measured from its own left edge.
      nav.scrollLeft = link.offsetLeft - (nav.clientWidth - link.offsetWidth) / 2;
  }, [pathname]);

  return (
    <nav
      ref={tabs}
      aria-label={label}
      className="relative flex gap-0.5 overflow-x-auto border-b border-line pb-1"
    >
      {groups.map((group) => {
        const isCurrent = group === active;
        const currentView = isCurrent ? group.views.find((v) => inView(pathname, v)) : undefined;
        const name = (
          <>
            {group.label}
            {currentView && group.views.length > 1 && (
              <span className="font-normal text-ink-3"> · {currentView.label}</span>
            )}
          </>
        );
        if (group.views.length === 1)
          return (
            <Link
              key={group.label}
              href={group.views[0]!.href}
              aria-current={isCurrent ? "page" : undefined}
              className={tabStyle(isCurrent)}
            >
              {name}
            </Link>
          );
        return (
          <SectionTab
            key={group.label}
            group={group}
            current={isCurrent}
            open={open === group.label}
            onOpenChange={(next) => {
              clearTimeout(timer.current);
              setOpen(next ? group.label : null);
            }}
            onHover={(inside) =>
              inside ? later(group.label, open ? 0 : OPEN_DELAY_MS) : later(null, CLOSE_DELAY_MS)
            }
            pathname={pathname}
          >
            {name}
          </SectionTab>
        );
      })}
    </nav>
  );
}

function SectionTab({
  group,
  current,
  open,
  onOpenChange,
  onHover,
  pathname,
  children,
}: {
  group: SectionGroup;
  current: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onHover: (inside: boolean) => void;
  pathname: string;
  children: ReactNode;
}) {
  // The last pointer on the tab: a mouse click follows the link, a tap opens the menu.
  const pointer = useRef<string>("mouse");
  // Where focus was when the pointer came: a menu opened by hovering gives it back (it never takes it from a form).
  const focusBefore = useRef<Element | null>(null);
  const hover = (inside: boolean) => (event: ReactPointerEvent) => {
    if (event.pointerType !== "mouse") return;
    if (inside && !open) {
      pointer.current = "mouse";
      focusBefore.current = document.activeElement;
    }
    onHover(inside);
  };
  useEffect(() => {
    if (!open || pointer.current !== "mouse") return;
    const before = focusBefore.current;
    const frame = requestAnimationFrame(() => {
      if (before instanceof HTMLElement && before !== document.body) before.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);
  return (
    <DropdownMenu.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DropdownMenu.Trigger asChild>
        <Link
          href={group.views[0]!.href}
          aria-current={current ? "page" : undefined}
          className={tabStyle(current)}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          onPointerDown={(event) => {
            pointer.current = event.pointerType;
            // A mouse opens the menu by resting on the tab, so a press does not toggle it (the click follows the link).
            if (event.pointerType === "mouse") event.preventDefault();
          }}
          onKeyDown={() => {
            pointer.current = "keyboard";
          }}
          onClick={(event) => {
            // A tap opened the menu on pointer down; it does not also follow the link.
            if (pointer.current === "mouse") onOpenChange(false);
            else event.preventDefault();
          }}
        >
          {children}
          <ChevronDown
            aria-hidden="true"
            className={cn("size-3.5 shrink-0 text-ink-3 transition-transform", open && "rotate-180")}
            strokeWidth={2}
          />
        </Link>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="start"
          sideOffset={4}
          onPointerEnter={hover(true)}
          onPointerLeave={hover(false)}
          // Focus goes back to the tab only when the menu was opened from the keyboard.
          onCloseAutoFocus={(event) => {
            if (pointer.current !== "keyboard") event.preventDefault();
          }}
          // A menu opened by hovering stays open when focus moves elsewhere (it is closed by moving away).
          onFocusOutside={(event) => {
            if (pointer.current === "mouse") event.preventDefault();
          }}
          className={cn(menuContent, "min-w-52")}
        >
          {group.views.map((view) => {
            const here = inView(pathname, view);
            return (
              <DropdownMenu.Item key={view.href} asChild className={menuItem}>
                <Link href={view.href} aria-current={here ? "page" : undefined}>
                  <span className="flex-1">{view.label}</span>
                  {here && <Check aria-label="Current" className="size-4 text-ink" />}
                </Link>
              </DropdownMenu.Item>
            );
          })}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * The pages behind one sidebar link (Gate: Visitors and Pickup), switched at the top of each. Shown only when the
 * person may open more than one of them.
 */
export function ViewSwitch({ label, views }: { label: string; views: { label: string; href: Route }[] }) {
  const pathname = usePathname();
  if (views.length < 2) return null;
  return (
    <nav
      aria-label={label}
      className="inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-line p-0.5"
    >
      {views.map((view) => {
        const current = pathname === view.href || pathname.startsWith(`${view.href}/`);
        return (
          <Link
            key={view.href}
            href={view.href}
            aria-current={current ? "page" : undefined}
            className={cn(
              "inline-flex h-7 shrink-0 items-center rounded-md px-2.5 text-sm whitespace-nowrap transition-colors",
              current ? "bg-subtle font-medium text-ink" : "text-ink-3 hover:bg-subtle/60 hover:text-ink",
            )}
          >
            {view.label}
          </Link>
        );
      })}
    </nav>
  );
}

/** Secondary navigation within a section, e.g. Settings → Profile / Campuses / Plan. */
export function SubNav({ label, items }: { label: string; items: { label: string; href: Route }[] }) {
  const pathname = usePathname();
  return (
    <nav aria-label={label} className="flex gap-0.5 overflow-x-auto border-b border-line pb-1">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-8 shrink-0 items-center rounded-md px-2.5 text-base whitespace-nowrap transition-colors",
              active ? "bg-subtle font-medium text-ink" : "text-ink-2 hover:bg-subtle/60 hover:text-ink",
            )}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

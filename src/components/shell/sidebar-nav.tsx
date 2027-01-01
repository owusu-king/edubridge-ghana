"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { ChevronRight, Plane, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { menuContent, menuItem, useFocusReturn } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { iconMotion } from "./nav-icon-motion";
import {
  currentLink,
  isFold,
  navGroups,
  navLinks,
  navRows,
  type NavFold,
  type NavLink,
  type ShellArea,
} from "./navigation";

/**
 * Leave's plane takes off and lands when its row is hovered or reached by keyboard (globals.css). Every other
 * icon makes its own gesture (nav-icon-motion.ts).
 */
const FLY = "group-hover:animate-icon-fly group-focus-visible:animate-icon-fly";

const ROW = "group flex h-10 items-center rounded-md text-base transition-colors lg:h-8 lg:text-sm";

function RowIcon({ icon: Icon, active }: { icon: LucideIcon; active: boolean }) {
  return (
    <Icon
      aria-hidden="true"
      data-motion={Icon === Plane ? undefined : iconMotion(Icon)}
      className={cn(
        "size-4 shrink-0 transition-colors",
        Icon === Plane && FLY,
        active ? "text-accent" : "text-ink-3 group-hover:text-ink-2",
      )}
      strokeWidth={1.75}
    />
  );
}

/** Names for icons that stand alone: each shows beside its icon under the pointer or the keyboard. */
function useIconNames() {
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const place = (label: string, target: HTMLElement) => {
    const r = target.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 8 });
  };
  const hide = () => setTip(null);
  const named = (label: string) => ({
    onMouseEnter: (e: MouseEvent<HTMLElement>) => place(label, e.currentTarget),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(":focus-visible")) place(label, e.currentTarget);
    },
    onMouseLeave: hide,
    onBlur: hide,
  });
  const shown: ReactNode =
    tip &&
    createPortal(
      <span
        role="presentation"
        style={{ top: tip.top, left: tip.left }}
        className="pointer-events-none fixed z-50 -translate-y-1/2 rounded-md bg-ink px-2 py-1 text-sm font-medium whitespace-nowrap text-canvas shadow-overlay"
      >
        {tip.label}
      </span>,
      document.body,
    );
  return { named, shown, hide };
}

type IconNames = ReturnType<typeof useIconNames>;

const ROW_SHAPE = { wide: "w-full gap-2.5 px-2.5", rail: "mx-auto w-9 justify-center" };
const CURRENT = "bg-surface font-semibold text-accent shadow-tab dark:bg-accent-soft/60 dark:font-medium";
const OTHER = "font-medium text-ink-2 hover:bg-frame-hover hover:text-ink";

/**
 * The sidebar's links. The menu never leaves (2026-12-31, the founder's choice): a section's pages unfold under its row,
 * one section at a time, and the page's own section is open. A list short enough to fit is shown whole (`navRows`).
 * With `rail`, only icons are shown, each named beside it, and a section opens its pages in a menu.
 */
export function SidebarNav({
  area,
  rail = false,
  onNavigate,
}: {
  area: ShellArea;
  rail?: boolean;
  onNavigate?: () => void;
}) {
  const links = navLinks(area);
  const current = currentLink(links, usePathname());
  const names = useIconNames();
  const rows = navRows(links);
  const here = rows.filter(isFold).find((f) => f.links.some((l) => l.href === current?.href))?.section;

  const [open, setOpen] = useState(here);
  const [seen, setSeen] = useState(here);
  // Going to a page, from anywhere, opens its section and folds away any other.
  if (here !== seen) {
    setSeen(here);
    setOpen(here);
  }

  const linkRow = (link: NavLink) => {
    const active = current?.href === link.href;
    return (
      <li key={link.label}>
        <Link
          href={link.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? link.label : undefined}
          {...(rail ? names.named(link.label) : {})}
          className={cn(ROW, rail ? ROW_SHAPE.rail : ROW_SHAPE.wide, active ? CURRENT : OTHER)}
        >
          <RowIcon icon={link.icon} active={active} />
          {!rail && <span className="min-w-0 truncate">{link.label}</span>}
        </Link>
      </li>
    );
  };

  return (
    <nav
      aria-label={area.kind === "platform" ? "Platform" : "School"}
      className={cn("overflow-x-clip", rail ? "space-y-1.5" : "space-y-3")}
    >
      {rows.length > 0 ? (
        <ul className="space-y-0.5">
          {rows.map((row) =>
            !isFold(row) ? (
              linkRow(row)
            ) : rail ? (
              <FoldMenu
                key={row.section}
                fold={row}
                holdsCurrent={row.section === here}
                current={current}
                names={names}
              />
            ) : (
              <Fold
                key={row.section}
                fold={row}
                open={row.section === open}
                holdsCurrent={row.section === here}
                current={current}
                onToggle={() => setOpen(row.section === open ? undefined : row.section)}
                onNavigate={onNavigate}
              />
            ),
          )}
        </ul>
      ) : (
        navGroups(links).map((g) => (
          <div
            key={g.section ?? "main"}
            className={cn(rail && g.section && "border-t border-frame-line pt-1.5")}
          >
            {g.section && !rail && (
              <p aria-hidden="true" className="mb-1 px-2.5 text-xs font-medium text-ink-3">
                {g.section}
              </p>
            )}
            <ul aria-label={g.section} className="space-y-0.5">
              {g.links.map(linkRow)}
            </ul>
          </div>
        ))
      )}
      {rail && names.shown}
    </nav>
  );
}

/** A section's row, and its pages unfolding under it. Folded, the row is marked when the page is one of them. */
function Fold({
  fold,
  open,
  holdsCurrent,
  current,
  onToggle,
  onNavigate,
}: {
  fold: NavFold;
  open: boolean;
  holdsCurrent: boolean;
  current?: NavLink;
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const marked = holdsCurrent && !open;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-current={marked ? "true" : undefined}
        onClick={onToggle}
        className={cn(ROW, ROW_SHAPE.wide, marked ? CURRENT : OTHER)}
      >
        <RowIcon icon={fold.icon} active={holdsCurrent} />
        <span className="min-w-0 flex-1 truncate text-left">{fold.section}</span>
        <ChevronRight
          aria-hidden="true"
          className={cn(
            "-mr-1 size-3.5 shrink-0 text-ink-3 transition-transform duration-200",
            open && "rotate-90",
          )}
          strokeWidth={2}
        />
      </button>
      {/* Folded, the pages take no room and cannot be reached; unfolding eases the rows below down. */}
      <div
        className={cn(
          "grid transition-[grid-template-rows,visibility] duration-200 ease-out",
          open ? "grid-rows-[1fr]" : "invisible grid-rows-[0fr]",
        )}
        onTransitionEnd={(e) => {
          // In a short window the last pages may have unfolded out of sight.
          if (open && e.target === e.currentTarget) e.currentTarget.scrollIntoView({ block: "nearest" });
        }}
      >
        <div className="overflow-hidden">
          <ul
            aria-label={fold.section}
            className="mt-0.5 mb-1.5 ml-4.5 space-y-0.5 border-l border-frame-line py-px pr-px pl-2"
          >
            {fold.links.map((link) => {
              const active = current?.href === link.href;
              return (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    prefetch={open ? undefined : false}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(ROW, "w-full px-2.5 lg:h-7.5", active ? CURRENT : OTHER)}
                  >
                    <span className="min-w-0 truncate">{link.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </li>
  );
}

/** Narrowed, a section's pages open in a menu beside its icon. */
function FoldMenu({
  fold,
  holdsCurrent,
  current,
  names,
}: {
  fold: NavFold;
  holdsCurrent: boolean;
  current?: NavLink;
  names: IconNames;
}) {
  const focus = useFocusReturn();
  return (
    <li>
      <DropdownMenu.Root onOpenChange={names.hide}>
        <DropdownMenu.Trigger
          {...names.named(fold.section)}
          {...focus.trigger}
          aria-label={fold.section}
          aria-current={holdsCurrent ? "true" : undefined}
          className={cn(
            ROW,
            ROW_SHAPE.rail,
            holdsCurrent ? CURRENT : OTHER,
            "data-[state=open]:bg-frame-hover",
          )}
        >
          <RowIcon icon={fold.icon} active={holdsCurrent} />
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            {...focus.content}
            side="right"
            align="start"
            sideOffset={10}
            className={cn(menuContent, "min-w-44")}
          >
            {fold.links.map((link) => (
              <DropdownMenu.Item key={link.href} asChild className={menuItem}>
                <Link
                  href={link.href}
                  aria-current={link.href === current?.href ? "page" : undefined}
                  className="aria-[current=page]:font-semibold aria-[current=page]:text-accent"
                >
                  {link.label}
                </Link>
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </li>
  );
}

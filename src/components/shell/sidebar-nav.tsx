"use client";

import { ArrowLeft, ChevronRight, Plane, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type FocusEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/cn";
import type { NavPrefs } from "@/lib/nav-prefs";
import { iconMotion } from "./nav-icon-motion";
import {
  currentLink,
  navGroups,
  navLinks,
  openingSections,
  SECTION_ICONS,
  type NavLink,
  type NavSection,
  type ShellArea,
} from "./navigation";

/**
 * Leave's plane takes off and lands when its row is hovered or reached by keyboard (globals.css). Every other
 * icon makes its own gesture (nav-icon-motion.ts).
 */
const FLY = "group-hover:animate-icon-fly group-focus-visible:animate-icon-fly";

const ROW =
  "group flex h-10 items-center rounded-md text-base font-medium transition-colors lg:h-8 lg:text-sm";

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

/**
 * The sidebar's links, one section at a time (2026-12-29, the founder's choice): the full menu holds the pages that
 * belong to no section and a row for each section; a section's row puts its pages in the menu's place, under a way
 * back. It follows the page: going to a page in a section, from anywhere, shows that section, and going to a page
 * outside them shows the full menu. A list short enough to fit is shown whole (`openingSections`). With `rail`, only
 * icons are shown, each named in a label beside it on hover or focus.
 */
export function SidebarNav({
  area,
  rail = false,
  onNavigate,
}: {
  area: ShellArea;
  rail?: NavPrefs["rail"];
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const links = navLinks(area);
  const current = currentLink(links, pathname);
  const opening = openingSections(links);
  const here = current?.section && opening.has(current.section) ? current.section : null;

  const [shown, setShown] = useState<NavSection | null>(here);
  // Set once the list has changed, so it is still when the page first loads.
  const [moved, setMoved] = useState(false);
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const show = (section: NavSection | null) => {
    setShown(section);
    setMoved(true);
    setTip(null);
  };
  const [seen, setSeen] = useState(here);
  if (here !== seen) {
    setSeen(here);
    if (here !== shown) show(here);
  }

  // The row that was pressed is gone once the list changes, so the keyboard goes on from the row that undoes it.
  const nav = useRef<HTMLElement>(null);
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    if (focusNext.current === null) return;
    nav.current
      ?.querySelector<HTMLElement>(`[data-nav-row="${focusNext.current}"]`)
      ?.focus({ preventScroll: true });
    focusNext.current = null;
  }, [shown]);
  const openSection = (section: NavSection) => {
    focusNext.current = "back";
    show(section);
  };
  const goBack = (section: NavSection) => {
    focusNext.current = section;
    show(null);
  };

  const placeTip = (label: string, target: HTMLElement) => {
    const r = target.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 8 });
  };
  /** Narrowed, a row's name shows beside it under the pointer or the keyboard. */
  const named = (label: string) =>
    rail
      ? {
          onMouseEnter: (e: MouseEvent<HTMLElement>) => placeTip(label, e.currentTarget),
          onFocus: (e: FocusEvent<HTMLElement>) => {
            if (e.currentTarget.matches(":focus-visible")) placeTip(label, e.currentTarget);
          },
          onMouseLeave: () => setTip(null),
          onBlur: () => setTip(null),
        }
      : {};
  const shape = rail ? "mx-auto w-9 justify-center" : "w-full gap-2.5 px-2.5";

  const linkRow = (link: NavLink, withIcon = true) => {
    const active = current?.href === link.href;
    return (
      <li key={link.label}>
        <Link
          href={link.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? link.label : undefined}
          {...named(link.label)}
          className={cn(
            ROW,
            shape,
            active ? "bg-accent-soft/60 text-accent" : "text-ink-2 hover:bg-subtle hover:text-ink",
          )}
        >
          {(withIcon || rail) && <RowIcon icon={link.icon} active={active} />}
          {!rail && <span className="min-w-0 truncate">{link.label}</span>}
        </Link>
      </li>
    );
  };

  const sectionRow = (section: NavSection) => {
    const holdsCurrent = section === here;
    return (
      <li key={section}>
        <button
          type="button"
          data-nav-row={section}
          aria-label={rail ? section : undefined}
          aria-current={holdsCurrent ? "true" : undefined}
          onClick={() => openSection(section)}
          {...named(section)}
          className={cn(
            ROW,
            shape,
            "hover:bg-subtle hover:text-ink",
            holdsCurrent ? "text-ink" : "text-ink-2",
          )}
        >
          <RowIcon icon={SECTION_ICONS[section]} active={holdsCurrent} />
          {!rail && (
            <>
              <span className="min-w-0 flex-1 truncate text-left">{section}</span>
              <ChevronRight
                aria-hidden="true"
                className="-mr-1 size-3.5 shrink-0 text-ink-3"
                strokeWidth={2}
              />
            </>
          )}
        </button>
      </li>
    );
  };

  const groups = navGroups(links);
  const openGroup = shown ? groups.find((g) => g.section === shown) : undefined;

  let list;
  if (shown && openGroup) {
    list = (
      <>
        <button
          type="button"
          data-nav-row="back"
          aria-label={`${shown}, back to the full menu`}
          onClick={() => goBack(shown)}
          {...named("Full menu")}
          className={cn(ROW, shape, "text-ink hover:bg-subtle")}
        >
          <ArrowLeft aria-hidden="true" className="size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
          {!rail && <span className="min-w-0 truncate">{shown}</span>}
        </button>
        <ul aria-label={shown} className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
          {openGroup.links.map((link) => linkRow(link, false))}
        </ul>
      </>
    );
  } else if (opening.size > 0) {
    list = (
      <ul className="space-y-0.5">
        {groups.flatMap((g) =>
          g.section && opening.has(g.section)
            ? [sectionRow(g.section)]
            : g.links.map((link) => linkRow(link)),
        )}
      </ul>
    );
  } else {
    list = (
      <div className={rail ? "space-y-1.5" : "space-y-3"}>
        {groups.map((g) => (
          <div key={g.section ?? "main"} className={cn(rail && g.section && "border-t border-line pt-1.5")}>
            {g.section && !rail && (
              <p aria-hidden="true" className="mb-1 px-2.5 text-xs font-medium text-ink-3">
                {g.section}
              </p>
            )}
            <ul aria-label={g.section} className="space-y-0.5">
              {g.links.map((link) => linkRow(link))}
            </ul>
          </div>
        ))}
      </div>
    );
  }

  return (
    <nav ref={nav} aria-label={area.kind === "platform" ? "Platform" : "School"} className="overflow-x-clip">
      <div
        key={shown ?? "all"}
        className={moved ? (shown ? "animate-nav-in" : "animate-nav-back") : undefined}
      >
        {list}
      </div>
      {rail &&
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
        )}
    </nav>
  );
}

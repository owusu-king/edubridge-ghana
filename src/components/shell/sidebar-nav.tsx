"use client";

import { ChevronRight, Plane } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useId, useState } from "react";
import { createPortal } from "react-dom";
import { Collapse } from "@/components/ui/collapse";
import { cn } from "@/lib/cn";
import { readNavPrefs, saveNavPrefs, sectionOpen, withSection, type NavPrefs } from "@/lib/nav-prefs";
import { iconMotion } from "./nav-icon-motion";
import {
  currentLink,
  defaultOpenSections,
  navLinks,
  type NavLink,
  type NavSection,
  type ShellArea,
} from "./navigation";

/**
 * Leave's plane takes off and lands when its row is hovered or reached by keyboard (globals.css). Every other
 * icon makes its own gesture (nav-icon-motion.ts).
 */
const FLY = "group-hover:animate-icon-fly group-focus-visible:animate-icon-fly";

/**
 * The sidebar's links. Sections fold (2026-12-01): each starts open or closed by the person's role
 * (`defaultOpenSections`) until they choose, and their choice is kept (`eb_nav` cookie). Going into a section opens
 * it, and it stays open until the person closes it. With `rail`, only icons are shown, every
 * section in turn, each named in a label beside it on hover or focus.
 */
export function SidebarNav({
  area,
  prefs,
  rail = false,
  onNavigate,
}: {
  area: ShellArea;
  prefs: NavPrefs;
  rail?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  // The sidebar and the mobile drawer can both be in the page, so section label ids are made unique.
  const id = useId();
  const links = navLinks(area);
  const current = currentLink(links, pathname);
  const defaults = area.kind === "school" ? defaultOpenSections(area.roles, links) : new Set<NavSection>();
  // A section opens when the person goes into it, and stays open until they close it: moving to another page never
  // folds a section away, so nothing slides under the pointer (2026-12-02: going from a student to Fees folded
  // Academics and moved Fees 264 pixels up).
  const here = current?.section;
  const [open, setOpen] = useState<Partial<Record<NavSection, boolean>>>(() => {
    const sections = [...new Set(links.flatMap((l) => (l.section ? [l.section] : [])))];
    return Object.fromEntries(sections.map((s) => [s, s === here || sectionOpen(prefs, s, defaults.has(s))]));
  });
  const [seen, setSeen] = useState(here);
  if (here !== seen) {
    setSeen(here);
    if (here && !open[here]) setOpen((o) => ({ ...o, [here]: true }));
  }
  const isOpen = (section: NavSection) => Boolean(open[section]);
  const toggle = (section: NavSection) => {
    const next = !isOpen(section);
    setOpen((o) => ({ ...o, [section]: next }));
    saveNavPrefs(withSection(readNavPrefs(), section, next));
  };
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTip = (label: string) => (event: { currentTarget: HTMLElement }) => {
    const r = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 8 });
  };

  // Consecutive links that share a section form one labelled group; links without a section lead.
  const groups: { section?: NavSection; links: NavLink[] }[] = [];
  for (const link of links) {
    const last = groups[groups.length - 1];
    if (last && last.section === link.section) last.links.push(link);
    else groups.push({ section: link.section, links: [link] });
  }

  const row = (link: NavLink) => {
    const { label, href, icon: Icon } = link;
    const active = current?.href === href;
    return (
      <li key={label}>
        <Link
          href={href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          aria-label={rail ? label : undefined}
          onMouseEnter={rail ? showTip(label) : undefined}
          onFocus={rail ? showTip(label) : undefined}
          onMouseLeave={rail ? () => setTip(null) : undefined}
          onBlur={rail ? () => setTip(null) : undefined}
          className={cn(
            "group flex h-9 items-center rounded-md text-base leading-none font-medium transition-colors",
            rail ? "mx-auto w-9 justify-center" : "gap-2.5 px-2.5",
            active ? "bg-accent-soft/60 text-accent" : "text-ink-2 hover:bg-subtle hover:text-ink",
          )}
        >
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
          {!rail && <span className="min-w-0 truncate">{label}</span>}
        </Link>
      </li>
    );
  };

  return (
    <nav
      aria-label={area.kind === "platform" ? "Platform" : "School"}
      className={rail ? "space-y-1.5" : "space-y-3"}
    >
      {groups.map((group) => {
        // Narrowed: each section folds the same way, behind a small marker named on hover.
        if (rail && group.section) {
          const section = group.section;
          const listId = `${id}-${section}-icons`;
          const expanded = isOpen(section);
          return (
            <div key={section} className="border-t border-line pt-1.5">
              <button
                type="button"
                aria-expanded={expanded}
                aria-controls={listId}
                aria-label={section}
                onClick={() => toggle(section)}
                onMouseEnter={showTip(section)}
                onFocus={showTip(section)}
                onMouseLeave={() => setTip(null)}
                onBlur={() => setTip(null)}
                className="mx-auto mb-0.5 flex h-5 w-9 items-center justify-center gap-0.5 rounded-md text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
              >
                {!expanded && section === current?.section && (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                )}
                <ChevronRight
                  aria-hidden="true"
                  className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
                  strokeWidth={2}
                />
              </button>
              <Collapse open={expanded} id={listId}>
                <ul aria-label={section} className="space-y-0.5">
                  {group.links.map(row)}
                </ul>
              </Collapse>
            </div>
          );
        }
        if (!group.section)
          return (
            <ul key="main" className="space-y-0.5">
              {group.links.map(row)}
            </ul>
          );
        const section = group.section;
        const labelId = `${id}-${section}`;
        const listId = `${id}-${section}-links`;
        const expanded = isOpen(section);
        const holdsCurrent = section === current?.section;
        return (
          <div key={section}>
            <button
              type="button"
              id={labelId}
              aria-expanded={expanded}
              aria-controls={listId}
              onClick={() => toggle(section)}
              className="group mb-1 flex h-6 w-full items-center justify-between rounded-md px-2.5 text-xs leading-5 font-medium text-ink-3 transition-colors hover:text-ink"
            >
              <span className="flex items-center gap-1.5">
                {section}
                {!expanded && holdsCurrent && (
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-accent" />
                )}
              </span>
              <ChevronRight
                aria-hidden="true"
                className={cn("size-3.5 transition-transform", expanded && "rotate-90")}
                strokeWidth={2}
              />
            </button>
            <Collapse open={expanded} id={listId}>
              <ul aria-labelledby={labelId} className="space-y-0.5">
                {group.links.map(row)}
              </ul>
            </Collapse>
          </div>
        );
      })}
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

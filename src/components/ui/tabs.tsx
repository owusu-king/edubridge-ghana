import type { Route } from "next";
import Link from "next/link";
import { cn } from "@/lib/cn";
import { ScrollNav } from "./scroll-nav";

/** The row tabs stand in: plain words over a hairline, scrolling sideways on a phone. */
export const tabRow =
  "relative flex gap-5 overflow-x-auto shadow-[inset_0_-1px_0_var(--color-line)] [scrollbar-width:none]";

/** A tab: the open one is dark with the accent under it. */
export const tabStyle = (current: boolean) =>
  cn(
    "inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 text-base whitespace-nowrap transition-colors outline-none",
    "focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-accent/50 focus-visible:ring-inset",
    current
      ? "border-accent font-medium text-ink"
      : "border-transparent text-ink-3 hover:border-line-strong hover:text-ink",
  );

/** The row a page's views stand in: one small outlined control, a step quieter than the tabs above it. */
export const viewRow =
  "relative inline-flex max-w-full gap-0.5 overflow-x-auto rounded-lg border border-transparent bg-subtle p-0.5 dark:border-line dark:bg-transparent [scrollbar-width:none]";

/** A view: the open one is filled. */
export const viewStyle = (current: boolean) =>
  cn(
    "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md [@media(pointer:coarse)]:h-10 px-2.5 text-sm whitespace-nowrap transition-colors",
    current
      ? "bg-surface font-medium text-ink shadow-tab dark:bg-subtle"
      : "text-ink-3 hover:text-ink dark:hover:bg-subtle/60",
  );

export interface TabLink {
  id: string;
  label: string;
  href: string;
  /** How many it holds, after its name. */
  count?: number;
}

/**
 * The parts of one record or page (a student's Fees, Home's Attendance), one at a time. Each is an
 * address (`?view=fees`), so it can be linked, reloaded and gone back to, and only its own data is loaded.
 */
export function Tabs({ label, tabs, current }: { label: string; tabs: TabLink[]; current: string }) {
  if (tabs.length < 2) return null;
  return (
    <ScrollNav label={label} current={current} className={tabRow}>
      {tabs.map((tab) => (
        <Link
          key={tab.id}
          href={tab.href as Route}
          scroll={false}
          aria-current={tab.id === current ? "page" : undefined}
          className={tabStyle(tab.id === current)}
        >
          {tab.label}
          {tab.count !== undefined && <span className="text-sm text-ink-3 tabular-nums">{tab.count}</span>}
        </Link>
      ))}
    </ScrollNav>
  );
}

/**
 * The views of one page that already sits under a row of tabs (Fees, Reports: Owed, Collected, Billed). Like `Tabs`, each
 * is an address and loads only its own data. It stands in a `PageBar`.
 */
export function Views({ label, views, current }: { label: string; views: TabLink[]; current: string }) {
  if (views.length < 2) return null;
  return (
    <ScrollNav label={label} current={current} className={viewRow}>
      {views.map((view) => (
        <Link
          key={view.id}
          href={view.href as Route}
          scroll={false}
          aria-current={view.id === current ? "page" : undefined}
          className={viewStyle(view.id === current)}
        >
          {view.label}
          {view.count !== undefined && (
            <span className="font-normal text-ink-3 tabular-nums"> {view.count}</span>
          )}
        </Link>
      ))}
    </ScrollNav>
  );
}

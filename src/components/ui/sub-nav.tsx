"use client";

import type { Route } from "next";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";
import { menuContent, menuItem, useFocusReturn } from "./menu";
import { splitPages, type SectionPage } from "./section-pages";
import { useCurrentInSight } from "./scroll-nav";
import { tabRow, tabStyle } from "./tabs";

export type { SectionPage } from "./section-pages";

/** Whether `pathname` is this page: its own address exactly, or one of its related pages or anything below them. */
function onPage(pathname: string, page: SectionPage): boolean {
  return (
    pathname === page.href ||
    (page.also ?? []).some((path) => pathname === path || pathname.startsWith(`${path}/`))
  );
}

/**
 * Navigation for a large section (Fees, Settings): the pages used every day are tabs, one click each, and the rest are
 * in a More menu at the end (2026-12-29; it was tabs whose pages showed on hover). On a page from the menu, More
 * takes that page's name. On a phone the tabs scroll sideways and More stays in sight.
 */
export function SectionNav({ label, pages }: { label: string; pages: SectionPage[] }) {
  const pathname = usePathname();
  const row = useCurrentInSight(pathname);
  const focusReturn = useFocusReturn();
  const { tabs, more } = splitPages(pages);
  const inMore = more.find((page) => onPage(pathname, page));

  return (
    <nav ref={row} aria-label={label} className={tabRow}>
      {tabs.map((page) => {
        const current = onPage(pathname, page);
        return (
          <Link
            key={page.href}
            href={page.href}
            aria-current={current ? "page" : undefined}
            className={tabStyle(current)}
          >
            {page.label}
          </Link>
        );
      })}
      {more.length > 0 && (
        // Its own background and hairline, because tabs pass under it on a phone.
        <div className="sticky right-0 -ml-3 shrink-0 bg-surface pl-3 shadow-[inset_0_-1px_0_var(--color-line)]">
          <DropdownMenu.Root modal={false}>
            <DropdownMenu.Trigger
              {...focusReturn.trigger}
              aria-current={inMore ? "true" : undefined}
              className={cn(tabStyle(Boolean(inMore)), "group cursor-default")}
            >
              {inMore ? (
                <>
                  {inMore.label}
                  <span className="sr-only">, more {label} pages</span>
                </>
              ) : (
                "More"
              )}
              <ChevronDown
                aria-hidden="true"
                className="size-3.5 shrink-0 text-ink-3 transition-transform group-data-[state=open]:rotate-180"
                strokeWidth={2}
              />
            </DropdownMenu.Trigger>
            <DropdownMenu.Portal>
              <DropdownMenu.Content
                align="end"
                sideOffset={4}
                collisionPadding={12}
                {...focusReturn.content}
                className={cn(menuContent, "min-w-52")}
              >
                {more.map((page) => (
                  <DropdownMenu.Item key={page.href} asChild className={menuItem}>
                    <Link href={page.href} aria-current={page === inMore ? "page" : undefined}>
                      <span className="flex-1">{page.label}</span>
                      {page === inMore && <Check aria-hidden="true" className="size-4 text-ink" />}
                    </Link>
                  </DropdownMenu.Item>
                ))}
              </DropdownMenu.Content>
            </DropdownMenu.Portal>
          </DropdownMenu.Root>
        </div>
      )}
    </nav>
  );
}

/** Secondary navigation within a section, e.g. Settings → Profile / Campuses / Plan. */
export function SubNav({ label, items }: { label: string; items: { label: string; href: Route }[] }) {
  const pathname = usePathname();
  const tabs = useCurrentInSight(pathname);
  // A record's own page (a month's payroll) belongs to the tab it was opened from: the closest address above it.
  const current = items
    .filter((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
    .sort((a, b) => b.href.length - a.href.length)[0];
  return (
    <nav ref={tabs} aria-label={label} className={tabRow}>
      {items.map((item) => {
        const active = item === current;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? (pathname === item.href ? "page" : "true") : undefined}
            className={tabStyle(active)}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}

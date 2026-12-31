import type { Route } from "next";

/** One page of a large section (Fees, Settings). */
export interface SectionPage {
  label: string;
  href: Route;
  /** Other pages that belong to this one (detail pages, related screens), matched with everything below them. */
  also?: string[];
  /** Used every day: a tab of its own even when the section has a More menu. */
  main?: boolean;
}

/** Up to this many pages all fit as tabs, so there is no menu. */
const FIT_AS_TABS = 6;

/** Which pages are tabs and which are under More. A menu never holds a single page: that page is a tab. */
export function splitPages(pages: SectionPage[]): { tabs: SectionPage[]; more: SectionPage[] } {
  const more = pages.filter((page) => !page.main);
  if (pages.length <= FIT_AS_TABS || more.length < 2) return { tabs: pages, more: [] };
  return { tabs: pages.filter((page) => page.main), more };
}

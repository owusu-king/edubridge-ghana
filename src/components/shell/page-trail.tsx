"use client";

import { ChevronRight } from "lucide-react";
import { usePathname } from "next/navigation";
import { currentLink, navLinks, type ShellArea } from "./navigation";

/**
 * Where the page is, in the bar over it: its section, then its sidebar link. Hidden from screen readers, which hear
 * the same from the sidebar's current link; nothing is shown for a page outside the sidebar (a person's account).
 */
export function PageTrail({ area }: { area: ShellArea }) {
  const current = currentLink(navLinks(area), usePathname());
  if (!current) return null;
  const section = area.kind === "platform" ? "Platform" : current.section;
  return (
    <p aria-hidden="true" className="flex items-center gap-1.5 text-sm text-ink-3">
      {section && (
        <>
          {section}
          <ChevronRight className="size-3.5" strokeWidth={2} />
        </>
      )}
      <span className="font-medium text-ink">{current.label}</span>
    </p>
  );
}

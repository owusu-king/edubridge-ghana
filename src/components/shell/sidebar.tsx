"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { readNavPrefs, saveNavPrefs, type NavPrefs } from "@/lib/nav-prefs";
import type { ShellArea } from "./navigation";
import { SearchButton } from "./search-provider";
import { SidebarNav } from "./sidebar-nav";

/**
 * The desktop sidebar: 184 pixels, one section at a time (2026-12-29; it was 248). It can be narrowed to icons
 * (2026-12-01), which gives wide tables 120 pixels more; the choice is kept with the person's other sidebar choices, so the server draws it the same way.
 */
export function DesktopSidebar({ area, prefs }: { area: ShellArea; prefs: NavPrefs }) {
  const [rail, setRail] = useState(prefs.rail);
  const toggleRail = () => {
    const next = !rail;
    setRail(next);
    saveNavPrefs({ ...readNavPrefs(), rail: next });
  };
  const railLabel = rail ? "Show the full sidebar" : "Narrow the sidebar";
  const RailIcon = rail ? PanelLeftOpen : PanelLeftClose;
  return (
    <aside
      className={cn(
        "sticky top-14 hidden h-[calc(100dvh-3.5rem)] flex-col border-r border-line bg-surface py-3 lg:flex print:hidden",
        rail ? "w-16 px-2" : "w-46 px-2",
      )}
    >
      {/* The scroll area reaches the sidebar edge so its scrollbar sits clear of the rows, never over them. */}
      <div
        className={cn(
          "flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain",
          rail ? "-mr-2 pr-0.5" : "-mr-2 pr-1",
        )}
      >
        <SidebarNav area={area} rail={rail} />
      </div>
      <div className={cn("flex items-center pt-2", rail ? "flex-col gap-1" : "justify-between")}>
        <button
          type="button"
          onClick={toggleRail}
          aria-label={railLabel}
          aria-pressed={rail}
          title={railLabel}
          className="inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
        >
          <RailIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
        <SearchButton />
      </div>
    </aside>
  );
}

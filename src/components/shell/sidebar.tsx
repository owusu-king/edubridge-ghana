"use client";

import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/cn";
import { readNavPrefs, saveNavPrefs, type NavPrefs } from "@/lib/nav-prefs";
import { ShellIdentity } from "./menus";
import type { ShellArea } from "./navigation";
import { SearchButton } from "./search-provider";
import { SidebarNav } from "./sidebar-nav";

/**
 * The desktop sidebar, the full height of the window with the school at its head, 184 pixels wide. It can be narrowed
 * to icons, which gives wide tables 120 pixels more; the choice is kept with the person's other choices, so the server
 * draws it the same way.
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
      aria-label="Sidebar"
      className={cn(
        "sticky top-0 row-span-2 hidden h-dvh flex-col border-r border-line bg-frame px-2 pb-3 lg:col-start-1 lg:row-start-1 lg:flex print:hidden",
        rail ? "w-16" : "w-46",
      )}
    >
      <div className={cn("shrink-0", rail ? "mx-auto flex h-14 items-center" : "pt-2.5 pb-2")}>
        <ShellIdentity area={area} look={rail ? "mark" : "head"} />
      </div>
      {/* The scroll area reaches the sidebar edge so its scrollbar sits clear of the rows, never over them. */}
      <div
        className={cn(
          "-mr-2 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain",
          rail ? "pr-0.5" : "pr-1",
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
          className="inline-flex size-9 items-center justify-center rounded-md text-ink-3 transition-colors hover:bg-frame-hover hover:text-ink"
        >
          <RailIcon aria-hidden="true" className="size-4" strokeWidth={1.75} />
        </button>
        <SearchButton />
      </div>
    </aside>
  );
}

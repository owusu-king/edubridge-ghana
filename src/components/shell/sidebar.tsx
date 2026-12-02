"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { readNavPrefs, saveNavPrefs, type NavPrefs } from "@/lib/nav-prefs";
import { ShellIdentity, SidebarFooter, type SidebarFooterProps } from "./menus";
import type { ShellArea } from "./navigation";
import { QuickFindButton } from "./quick-find";
import { SidebarNav } from "./sidebar-nav";

/**
 * The desktop sidebar. It can be narrowed to icons (2026-12-01), which gives wide tables about 115 pixels more on a
 * 1,366-pixel laptop; the choice is kept with the person's other sidebar choices, so the server draws it the same way.
 */
export function DesktopSidebar({
  area,
  prefs,
  menu,
}: {
  area: ShellArea;
  prefs: NavPrefs;
  menu: SidebarFooterProps;
}) {
  const [rail, setRail] = useState(prefs.rail);
  const toggleRail = () => {
    const next = !rail;
    setRail(next);
    saveNavPrefs({ ...readNavPrefs(), rail: next });
  };
  return (
    <aside
      className={cn(
        "sticky top-0 hidden h-dvh flex-col border-r border-line bg-canvas py-3 lg:flex print:hidden",
        rail ? "w-16 px-2" : "w-[15.5rem] px-3",
      )}
    >
      <ShellIdentity area={area} compact={rail} />
      <div className="mt-4">
        <QuickFindButton compact={rail} records={area.kind === "school"} />
      </div>
      {/* The scroll area reaches the sidebar edge so its scrollbar sits clear of the rows, never over them. */}
      <div
        className={cn(
          "mt-4 flex-1 [scrollbar-gutter:stable] overflow-y-auto overscroll-contain",
          rail ? "-mr-2 pr-0.5" : "-mr-3 pr-2.5",
        )}
      >
        <SidebarNav area={area} prefs={prefs} rail={rail} />
      </div>
      <div className="pt-3">
        <SidebarFooter {...menu} rail={rail} onToggleRail={toggleRail} />
      </div>
    </aside>
  );
}

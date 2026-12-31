import type { ThemeChoice } from "@/lib/theme";
import { ShellIdentity, ThemeMenu, UserMenu, type UserMenuProps } from "./menus";
import { MobileNav } from "./mobile-nav";
import type { ShellArea } from "./navigation";
import { SearchButton } from "./search-provider";

/**
 * The bar over every page: the school at the left, the theme and the person at the right (2026-12-28). Below 1024px, where the sidebar is
 * a drawer, its menu button and the search button join it.
 */
export function TopBar({ area, theme, menu }: { area: ShellArea; theme: ThemeChoice; menu: UserMenuProps }) {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6 lg:col-span-2 lg:px-3 print:hidden">
      <div className="lg:hidden">
        <MobileNav area={area} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="lg:w-[14rem]">
          <ShellIdentity area={area} />
        </div>
      </div>
      <div className="flex items-center gap-1">
        <SearchButton className="lg:hidden" />
        <ThemeMenu theme={theme} />
      </div>
      <UserMenu {...menu} />
    </header>
  );
}

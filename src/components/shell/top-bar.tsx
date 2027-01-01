import type { ThemeChoice } from "@/lib/theme";
import { ShellIdentity, ThemeMenu, UserMenu, type UserMenuProps } from "./menus";
import { MobileNav } from "./mobile-nav";
import type { ShellArea } from "./navigation";
import { PageTrail } from "./page-trail";
import { SearchButton } from "./search-provider";

/**
 * The bar over the page, and only the page: where it is at the left, the theme and the person at the right. The sidebar
 * runs the full height beside it with the school at its head (2026-12-31, the founder's choice). Below 1024px, where the
 * sidebar is a drawer, the bar holds its menu button, the school and the search button instead.
 */
export function TopBar({ area, theme, menu }: { area: ShellArea; theme: ThemeChoice; menu: UserMenuProps }) {
  // From 1024px the left padding puts the trail in line with the page's content, which is centred up to 72rem wide.
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-surface px-4 sm:px-6 lg:col-start-2 lg:pr-4 lg:pl-[max(2rem,calc((100%-72rem)/2+2rem))] print:hidden">
      <div className="lg:hidden">
        <MobileNav area={area} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="lg:hidden">
          <ShellIdentity area={area} look="bar" />
        </div>
        <div className="hidden lg:block">
          <PageTrail area={area} />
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

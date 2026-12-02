import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { NAV_COOKIE, parseNavPrefs } from "@/lib/nav-prefs";
import { explicitTheme, THEME_COOKIE, type ThemeChoice } from "@/lib/theme";
import { ROLE_LABELS, ROLES } from "@/server/authz/permissions";
import { MobileNav } from "./mobile-nav";
import { UserMenu } from "./menus";
import { areaTitle, type ShellArea } from "./navigation";
import { QuickFindButton, QuickFindProvider } from "./quick-find";
import { DesktopSidebar } from "./sidebar";

export interface AppShellProps {
  area: ShellArea;
  user: { name: string; email: string };
  isPlatformAdmin: boolean;
  signOut: () => Promise<void>;
  /** A line shown above every page, e.g. that this is a demonstration school. */
  notice?: ReactNode;
  children: ReactNode;
}

/** Desktop: fixed sidebar. Mobile: top bar with a navigation drawer. */
export async function AppShell({ area, user, isPlatformAdmin, signOut, notice, children }: AppShellProps) {
  const jar = await cookies();
  const theme: ThemeChoice = explicitTheme(jar.get(THEME_COOKIE)?.value) ?? "system";
  // Sections opened or closed and the narrowed sidebar, as the person left them on this device.
  const navPrefs = parseNavPrefs(jar.get(NAV_COOKIE)?.value);
  // Shown under the person's name in the profile menu: their roles here, in the usual order.
  const role =
    area.kind === "platform"
      ? "Platform administrator"
      : ROLES.filter((r) => area.roles.includes(r))
          .map((r) => ROLE_LABELS[r])
          .join(", ") || "Member";
  const menu = { name: user.name, role, signOut, isPlatformAdmin, theme };
  return (
    <QuickFindProvider area={area}>
      <div className="min-h-dvh lg:grid lg:grid-cols-[auto_1fr] print:block">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>

        <DesktopSidebar area={area} prefs={navPrefs} menu={menu} />

        <div className="flex min-h-dvh min-w-0 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-canvas/95 px-4 backdrop-blur lg:hidden print:hidden">
            <MobileNav area={area} prefs={navPrefs} />
            <span className="min-w-0 flex-1 truncate text-base font-semibold">{areaTitle(area)}</span>
            <QuickFindButton compact records={area.kind === "school"} />
            <UserMenu {...menu} compact />
          </header>
          {notice && (
            <div
              role="note"
              className="border-b border-caution/20 bg-caution-soft px-4 py-2 text-sm text-caution sm:px-6 lg:px-10 print:hidden"
            >
              {notice}
            </div>
          )}
          <main id="main" className="flex-1 bg-surface lg:min-h-dvh">
            <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-10 lg:py-10">
              {children}
            </div>
          </main>
        </div>
      </div>
    </QuickFindProvider>
  );
}

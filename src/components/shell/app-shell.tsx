import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import { NAV_COOKIE, parseNavPrefs } from "@/lib/nav-prefs";
import { explicitTheme, THEME_COOKIE, type ThemeChoice } from "@/lib/theme";
import { ROLE_LABELS, ROLES } from "@/server/authz/permissions";
import type { ShellArea } from "./navigation";
import { DesktopSidebar } from "./sidebar";
import { SearchProvider } from "./search-provider";
import { TopBar } from "./top-bar";

export interface AppShellProps {
  area: ShellArea;
  user: { name: string; email: string };
  isPlatformAdmin: boolean;
  signOut: () => Promise<void>;
  /** A line shown above every page, e.g. that this is a demonstration school. */
  notice?: ReactNode;
  /** The notice informs (a demonstration school) and is not a warning (support access, an overdue invoice). */
  quietNotice?: boolean;
  children: ReactNode;
}

/** The sidebar (a drawer below 1024px) at full height; beside it the page, under its own bar. */
export async function AppShell({
  area,
  user,
  isPlatformAdmin,
  signOut,
  notice,
  quietNotice = false,
  children,
}: AppShellProps) {
  const jar = await cookies();
  const theme: ThemeChoice = explicitTheme(jar.get(THEME_COOKIE)?.value) ?? "system";
  // The narrowed sidebar and the search bar, as the person left them on this device.
  const navPrefs = parseNavPrefs(jar.get(NAV_COOKIE)?.value);
  // Shown under the person's name in the profile menu: their roles here, in the usual order.
  const role =
    area.kind === "platform"
      ? "Platform administrator"
      : ROLES.filter((r) => area.roles.includes(r))
          .map((r) => ROLE_LABELS[r])
          .join(", ") || "Member";
  const menu = { name: user.name, role, signOut, isPlatformAdmin };
  return (
    <SearchProvider area={area} shown={navPrefs.search}>
      <div className="min-h-dvh bg-page lg:grid lg:grid-cols-[auto_minmax(0,1fr)] lg:grid-rows-[auto_1fr] print:block">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-ink px-3 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
        >
          Skip to content
        </a>

        <TopBar area={area} theme={theme} menu={menu} />
        <DesktopSidebar area={area} prefs={navPrefs} />

        <div className="flex min-w-0 flex-col max-lg:min-h-[calc(100dvh-3.5rem)] lg:col-start-2">
          {notice && (
            <div
              role="note"
              className={cn(
                "border-b px-4 py-2 text-sm sm:px-6 lg:px-8 print:hidden",
                quietNotice
                  ? "border-line text-ink-2 dark:border-caution/20 dark:bg-caution-soft dark:text-caution [&_strong]:text-caution"
                  : "border-caution/20 bg-caution-soft text-caution",
              )}
            >
              {notice}
            </div>
          )}
          <main id="main" className="flex-1">
            {/* Room at the end for the search bar, so it never rests on the last line. */}
            <div className="mx-auto w-full max-w-6xl px-4 pt-5 pb-24 sm:px-6 sm:pt-7 lg:px-8 lg:pt-8 print:pb-0">
              {children}
            </div>
          </main>
        </div>
      </div>
    </SearchProvider>
  );
}

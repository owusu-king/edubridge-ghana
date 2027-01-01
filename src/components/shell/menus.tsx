"use client";

import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  Check,
  ChevronsUpDown,
  LogOut,
  Monitor,
  MonitorDown,
  Moon,
  Sun,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Avatar } from "@/components/ui/layout";
import { SchoolMonogram } from "@/components/ui/monogram";
import { menuContent, menuItem, menuItemDanger, useFocusReturn } from "@/components/ui/menu";
import { cn } from "@/lib/cn";
import { initials } from "@/lib/format";
import { schoolNameLines } from "@/lib/school-name";
import { THEME_CANVAS, THEME_COOKIE, type ThemeChoice } from "@/lib/theme";
import { Wordmark } from "@/components/ui/wordmark";
import type { SchoolOption, ShellArea } from "./navigation";
import { SchoolName } from "./school-name";
import { schoolPath } from "@/lib/routes";
import { clearOfflineData } from "@/components/attendance/offline";
import { toast } from "@/components/ui/toast";
import { INSTALL_HELP, promptInstall, useInstall } from "./install";

/**
 * How the school is shown: at the `head` of the sidebar as a logotype, its logo over its name; in the
 * phone's `bar`; or, in the narrowed sidebar, by its `mark` alone: its logo, or its initials.
 */
type IdentityLook = "head" | "bar" | "mark";

function SchoolIdentity({
  school,
  look,
  switches,
}: {
  school: SchoolOption;
  look: IdentityLook;
  switches: boolean;
}) {
  const logo = school.logoUrl && (
    // eslint-disable-next-line @next/next/no-img-element -- the school's own logo
    <img
      src={school.logoUrl}
      alt=""
      className={cn("shrink-0 object-contain", look === "head" ? "h-10 max-w-28 object-left" : "size-8")}
    />
  );
  if (look === "mark")
    return (
      <>
        {logo || (
          <span aria-hidden="true" className="font-display text-lg font-semibold tracking-tight text-ink">
            {initials(schoolNameLines(school.name, school.nameLead).lead)}
          </span>
        )}
        <span className="sr-only">{school.name}</span>
      </>
    );
  return (
    <span
      className={cn(
        "flex min-w-0 flex-1 text-left",
        look === "head" ? "flex-col items-start gap-2" : "items-center gap-2.5",
      )}
    >
      {logo}
      <SchoolName name={school.name} lead={school.nameLead} look={look} inset={switches} />
    </span>
  );
}

/** The school, and the way to the person's other schools when they have more than one. */
export function SchoolSwitcher({
  current,
  schools,
  look,
}: {
  current: SchoolOption;
  schools: SchoolOption[];
  look: IdentityLook;
}) {
  const switches = schools.length > 1;
  const identity = <SchoolIdentity school={current} look={look} switches={switches} />;
  const box = look === "head" ? "gap-1 px-2.5 py-1.5" : "gap-2 px-1.5 py-1";
  const focus = useFocusReturn();
  if (!switches)
    return (
      <div className={cn("flex items-center", box)} title={look === "head" ? undefined : current.name}>
        {identity}
      </div>
    );
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        {...focus.trigger}
        className={cn(
          "relative flex w-full items-center rounded-md transition-colors",
          look === "bar" ? "hover:bg-subtle" : "hover:bg-frame-hover",
          box,
        )}
        aria-label={`Current school: ${current.name}. Switch school`}
        title={look === "head" ? undefined : current.name}
      >
        {identity}
        {look !== "mark" && (
          // At the sidebar's head the arrows end the last line, so the name keeps the full width.
          <ChevronsUpDown
            aria-hidden="true"
            className={cn("size-4 shrink-0 text-ink-3", look === "head" && "absolute right-2 bottom-1.5")}
            strokeWidth={1.75}
          />
        )}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content {...focus.content} align="start" sideOffset={6} className={menuContent}>
          <DropdownMenu.Label className="px-2.5 pt-1.5 pb-1 text-xs font-medium text-ink-3">
            Your schools
          </DropdownMenu.Label>
          {schools.map((school) => (
            <DropdownMenu.Item key={school.slug} asChild className={menuItem}>
              <Link href={schoolPath(school.slug)}>
                <SchoolMonogram name={school.name} className="size-6 rounded-sm text-xs" />
                <span className="flex-1 truncate">{school.name}</span>
                {school.slug === current.slug && <Check aria-label="Current" className="size-4 text-ink" />}
              </Link>
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

const THEMES: { value: ThemeChoice; label: string; Icon: LucideIcon }[] = [
  { value: "system", label: "System", Icon: Monitor },
  { value: "light", label: "Light", Icon: Sun },
  { value: "dark", label: "Dark", Icon: Moon },
];

/**
 * The person's theme. Applied to <html> at once and kept in a cookie for a year, then the page is refreshed
 * so the server-rendered <html> agrees with it. "System" removes the cookie and follows the device again.
 */
function useThemeChoice(initial: ThemeChoice) {
  const router = useRouter();
  const [theme, setTheme] = useState(initial);
  function choose(value: string) {
    const next = (THEMES.find((t) => t.value === value) ?? THEMES[0]!).value;
    setTheme(next);
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    if (next === "system") {
      document.cookie = `${THEME_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax${secure}`;
      delete document.documentElement.dataset.theme;
    } else {
      document.cookie = `${THEME_COOKIE}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
      document.documentElement.dataset.theme = next;
    }
    paintThemeColor(next);
    router.refresh();
  }
  return [theme, choose] as const;
}

/**
 * The browser's (and an installed window's) title-bar colour, changed in the same moment as the page. Otherwise it
 * waits for the server's refresh, which writes the same colour a moment later. Every theme-colour tag gets the new
 * colour, whichever device setting it was written for.
 */
function paintThemeColor(choice: ThemeChoice) {
  const deviceDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  for (const meta of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) {
    const media = meta.getAttribute("media") ?? "";
    const scheme =
      choice !== "system"
        ? choice
        : media.includes("dark")
          ? "dark"
          : media.includes("light")
            ? "light"
            : deviceDark
              ? "dark"
              : "light";
    meta.content = THEME_CANVAS[scheme];
  }
}

/** The theme, one small button beside the person: a sun in the light, a moon in the dark, and the three choices behind it. */
export function ThemeMenu({ theme: initial }: { theme: ThemeChoice }) {
  const [theme, choose] = useThemeChoice(initial);
  const focus = useFocusReturn();
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        {...focus.trigger}
        aria-label={`Theme: ${THEMES.find((t) => t.value === theme)!.label}`}
        title="Theme"
        className="grid size-9 shrink-0 place-items-center rounded-full text-ink-3 transition-colors hover:bg-subtle hover:text-ink data-[state=open]:bg-subtle data-[state=open]:text-ink"
      >
        <Sun aria-hidden="true" className="size-[1.125rem] dark:hidden" strokeWidth={1.75} />
        <Moon aria-hidden="true" className="hidden size-[1.125rem] dark:block" strokeWidth={1.75} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          {...focus.content}
          align="end"
          sideOffset={6}
          className={`${menuContent} min-w-40!`}
        >
          <DropdownMenu.RadioGroup value={theme} onValueChange={choose}>
            {THEMES.map(({ value, label, Icon }) => (
              <DropdownMenu.RadioItem key={value} value={value} className={menuItem}>
                <Icon aria-hidden="true" className="size-4" strokeWidth={1.75} />
                <span className="flex-1">{label}</span>
                <DropdownMenu.ItemIndicator>
                  <Check aria-hidden="true" className="size-4 text-ink" />
                </DropdownMenu.ItemIndicator>
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export interface UserMenuProps {
  name: string;
  /** The person's role in this area, e.g. "Proprietor" (shown under their name). */
  role: string;
  signOut: () => Promise<void>;
  isPlatformAdmin?: boolean;
}

/** The person, at the right end of the top bar: their account, their schools and signing out. */
export function UserMenu({ name, role, signOut, isPlatformAdmin = false }: UserMenuProps) {
  // The form lives outside the menu: Radix unmounts menu content on select, before a nested form submits.
  const signOutForm = useRef<HTMLFormElement>(null);
  const focus = useFocusReturn();
  const install = useInstall();
  const onAccount = usePathname().startsWith("/account");
  return (
    <DropdownMenu.Root>
      <form ref={signOutForm} action={signOut} hidden />
      <DropdownMenu.Trigger
        {...focus.trigger}
        aria-label={`Profile: ${name}`}
        aria-current={onAccount ? "page" : undefined}
        className="rounded-full transition-shadow hover:ring-2 hover:ring-accent aria-[current]:ring-2 aria-[current]:ring-accent data-[state=open]:ring-2 data-[state=open]:ring-accent"
      >
        <Avatar initials={initials(name)} />
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          {...focus.content}
          align="end"
          sideOffset={6}
          className={`${menuContent} max-w-64`}
        >
          <div className="flex items-center gap-2.5 px-2.5 py-2">
            <Avatar label={name} initials={initials(name)} size="sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-ink">{name}</p>
              <p className="truncate text-xs text-ink-3">{role}</p>
            </div>
          </div>
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/account">Your account</Link>
          </DropdownMenu.Item>
          <DropdownMenu.Item asChild className={menuItem}>
            <Link href="/schools">All schools</Link>
          </DropdownMenu.Item>
          {isPlatformAdmin && (
            <DropdownMenu.Item asChild className={menuItem}>
              <Link href="/admin">Platform administration</Link>
            </DropdownMenu.Item>
          )}
          {install && (
            <>
              <DropdownMenu.Separator className="my-1 h-px bg-line" />
              <DropdownMenu.Item
                className={menuItem}
                onSelect={() => {
                  if (install === "prompt") {
                    void promptInstall().then((done) => {
                      if (done) toast("Installed. Open EduBridge from your Start menu, Dock or home screen.");
                    });
                  } else toast(INSTALL_HELP[install], "positive", 10_000);
                }}
              >
                <MonitorDown aria-hidden="true" className="size-4" />
                Install EduBridge
              </DropdownMenu.Item>
            </>
          )}
          <DropdownMenu.Separator className="my-1 h-px bg-line" />
          <DropdownMenu.Item
            className={menuItemDanger}
            onSelect={() => void clearOfflineData().finally(() => signOutForm.current?.requestSubmit())}
          >
            <LogOut aria-hidden="true" className="size-4" />
            Sign out
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** Top-left identity: the school (with switcher) or the platform. */
export function ShellIdentity({ area, look }: { area: ShellArea; look: IdentityLook }) {
  if (area.kind === "platform") {
    return (
      <div
        className={cn(
          "flex items-center justify-between gap-2",
          look === "head" ? "px-2.5 py-1" : "px-1.5 py-1",
        )}
      >
        <Wordmark compact={look === "mark"} />
        {look !== "mark" && (
          <span className="hidden text-xs font-medium text-ink-3 sm:inline lg:hidden">Platform</span>
        )}
      </div>
    );
  }
  return <SchoolSwitcher current={area.school} schools={area.schools} look={look} />;
}

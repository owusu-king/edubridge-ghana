import type { Route } from "next";
import {
  Banknote,
  Blocks,
  BedDouble,
  BookOpen,
  Boxes,
  Building2,
  Bus,
  CalendarCheck,
  CalendarDays,
  CalendarClock,
  ChartLine,
  ClipboardList,
  Coins,
  ContactRound,
  DoorOpen,
  House,
  LifeBuoy,
  MapPin,
  GraduationCap,
  IdCard,
  Inbox,
  KeyRound,
  Landmark,
  Layers,
  Megaphone,
  MessageSquareText,
  NotebookPen,
  Plane,
  Receipt,
  School,
  ScrollText,
  ShieldCheck,
  Settings,
  SlidersHorizontal,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  Warehouse,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { allowed, type Access, type Permission, type Role } from "@/server/authz/permissions";
import type { Feature } from "@/lib/plan";
import { schoolPath } from "@/lib/routes";
import type { SectionPage } from "@/components/ui/sub-nav";

export interface SchoolOption {
  slug: string;
  name: string;
  /** The school's logo, when it has one (TEN-04). */
  logoUrl?: string | null;
  /** The words the school chose to set large in its name; null: worked out (lib/school-name.ts). */
  nameLead?: string | null;
}

/** Which part of the product the shell is framing. Serializable, so it can cross to client components. */
export type ShellArea =
  | {
      kind: "school";
      school: SchoolOption;
      schools: SchoolOption[];
      roles: Role[];
      features: Feature[];
      modules?: Record<string, { state: "active" | "read_only" | "off" }>;
    }
  | { kind: "platform" };

export interface NavLink {
  label: string;
  href: Route;
  icon: LucideIcon;
  /** Match only the exact path, not sub-paths (for section roots). */
  exact?: boolean;
  /** Paths (and everything under them) that also make this link current: its other pages. */
  activePrefixes?: string[];
  /** The labelled group the link sits in; links without one lead the list. */
  section?: NavSection;
}

export type NavSection = "Academics" | "Finance" | "People" | "Operations" | "Administration";

/**
 * Settings, each page shown only to roles that may use it. Those marked `main` are tabs; the rest are under More
 * (2026-12-29). Campuses, Plan and Audit log have their own pages under Administration. Addresses never change.
 */
const SETTINGS_PAGES: readonly {
  label: string;
  segment: string;
  permissions: Permission[];
  main?: boolean;
}[] = [
  { label: "Profile", segment: "settings", permissions: ["school.settings.manage"], main: true },
  { label: "Calendar", segment: "settings/calendar", permissions: ["academics.manage"], main: true },
  { label: "Attendance", segment: "settings/attendance", permissions: ["attendance.manage"], main: true },
  { label: "Messages", segment: "settings/messages", permissions: ["fees.manage"], main: true },
  { label: "Security", segment: "settings/security", permissions: ["security.manage"], main: true },
  { label: "Assistant", segment: "settings/assistant", permissions: ["assistant.manage"] },
  { label: "Safeguarding", segment: "settings/safeguarding", permissions: ["safeguarding.appoint"] },
  { label: "Support access", segment: "settings/support", permissions: ["support.manage"] },
  { label: "Data export", segment: "settings/export", permissions: ["data.export", "fees.export"] },
];

/** Every Settings page this person may open, in order. The first is where the sidebar's Settings link goes. */
export function settingsPages(slug: string, access: Access): SectionPage[] {
  return SETTINGS_PAGES.filter((page) => page.permissions.some((p) => allowed(access, p))).map((page) => ({
    label: page.label,
    href: schoolPath(slug, page.segment),
    main: page.main,
  }));
}

/** One page of a link that groups several (Gate: Visitors and Pickup). */
interface NavView {
  label: string;
  segment: string;
  permission: Permission;
  icon: LucideIcon;
}

/**
 * Only modules that actually exist appear here. Nothing is shown as available before it works.
 * Listed in display order: the unlabelled essentials first, then each section in turn.
 */
const SCHOOL_NAV: readonly {
  label: string;
  segment: string;
  icon: LucideIcon;
  permission: Permission;
  /** Left out when the member has this permission too (a fuller link covers it). */
  hideWith?: Permission;
  section?: NavSection;
  /**
   * Pages done by the same people for one job, behind one link (2026-12-01). The link opens the first one the person
   * may use and switches between them in the page (`groupedViews`); with only one, it takes that page's name.
   */
  views?: readonly NavView[];
}[] = [
  { label: "Home", segment: "", icon: House, permission: "school.view" },
  { label: "Insights", segment: "insights", icon: ChartLine, permission: "insights.view" },
  { label: "Assistant", segment: "assistant", icon: MessageSquareText, permission: "assistant.use" },
  {
    label: "Communication",
    segment: "announcements",
    icon: Megaphone,
    permission: "communication.send",
    views: [
      { label: "Announcements", segment: "announcements", permission: "communication.send", icon: Megaphone },
      { label: "Events", segment: "events", permission: "events.view", icon: CalendarDays },
    ],
  },

  {
    label: "Students",
    segment: "students",
    icon: GraduationCap,
    permission: "students.view",
    section: "Academics",
  },
  {
    label: "Admissions",
    segment: "admissions",
    icon: UserPlus,
    permission: "admissions.view",
    section: "Academics",
  },
  { label: "Classes", segment: "classes", icon: School, permission: "classes.view", section: "Academics" },
  {
    label: "Timetable",
    segment: "timetable",
    icon: CalendarClock,
    permission: "timetable.view",
    section: "Academics",
  },
  {
    label: "Attendance",
    segment: "attendance",
    icon: CalendarCheck,
    permission: "attendance.take",
    section: "Academics",
  },
  {
    label: "Assessment",
    segment: "assessment",
    icon: ClipboardList,
    permission: "assessment.enter",
    section: "Academics",
  },
  {
    label: "Early warning",
    segment: "early-warning",
    icon: LifeBuoy,
    permission: "early_warning.view",
    section: "Academics",
  },

  { label: "Fees", segment: "fees", icon: Wallet, permission: "fees.view", section: "Finance" },
  { label: "Finances", segment: "finance", icon: Landmark, permission: "finance.view", section: "Finance" },
  { label: "Payroll", segment: "payroll", icon: Banknote, permission: "payroll.view", section: "Finance" },
  {
    label: "Payslips",
    segment: "payroll",
    icon: Banknote,
    permission: "payroll.own",
    hideWith: "payroll.view",
    section: "Finance",
  },

  { label: "Staff", segment: "staff", icon: IdCard, permission: "staff.view", section: "People" },
  { label: "Leave", segment: "leave", icon: Plane, permission: "leave.request", section: "People" },

  {
    label: "Safeguarding",
    segment: "safeguarding",
    icon: ShieldCheck,
    permission: "safeguarding.report",
    section: "Operations",
  },
  {
    label: "Gate",
    segment: "visitors",
    icon: DoorOpen,
    permission: "visitors.view",
    section: "Operations",
    views: [
      { label: "Visitors", segment: "visitors", permission: "visitors.view", icon: DoorOpen },
      { label: "Pickup", segment: "pickup", permission: "pickup.view", icon: UserCheck },
    ],
  },
  {
    label: "Transport",
    segment: "transport",
    icon: Bus,
    permission: "transport.view",
    section: "Operations",
  },
  {
    label: "Transport",
    segment: "transport/trips",
    icon: Bus,
    permission: "transport.trips",
    hideWith: "transport.view",
    section: "Operations",
  },
  {
    label: "Inventory",
    segment: "inventory",
    icon: Boxes,
    permission: "inventory.view",
    section: "Operations",
  },
  {
    label: "Maintenance",
    segment: "inventory/maintenance",
    icon: Wrench,
    permission: "maintenance.report",
    hideWith: "inventory.view",
    section: "Operations",
  },
  { label: "Library", segment: "library", icon: BookOpen, permission: "library.view", section: "Operations" },
  {
    label: "Boarding",
    segment: "boarding",
    icon: BedDouble,
    permission: "boarding.view",
    section: "Operations",
  },

  {
    label: "Members",
    segment: "members",
    icon: Users,
    permission: "members.view",
    section: "Administration",
  },
  // Their own pages since 2026-12-02 (they were Settings tabs; the old addresses redirect: next.config.ts).
  {
    label: "Campuses",
    segment: "campuses",
    icon: MapPin,
    permission: "campuses.manage",
    section: "Administration",
  },
  { label: "Plan", segment: "plan", icon: Receipt, permission: "plan.view", section: "Administration" },
  {
    label: "Audit log",
    segment: "audit",
    icon: ScrollText,
    permission: "audit.view",
    section: "Administration",
  },
];

/** A grouped link's pages this person may open, in order (for its in-page switch). */
export function groupedViews(
  label: "Communication" | "Gate",
  slug: string,
  access: Access,
): { label: string; href: Route }[] {
  const item = SCHOOL_NAV.find((i) => i.label === label);
  return (item?.views ?? [])
    .filter((v) => allowed(access, v.permission))
    .map((v) => ({ label: v.label, href: schoolPath(slug, v.segment) }));
}

export function navLinks(area: ShellArea): NavLink[] {
  if (area.kind === "platform") {
    return [
      { label: "Schools", href: "/admin" as Route, icon: Building2, exact: true },
      { label: "Plans", href: "/admin/plans" as Route, icon: Layers },
      { label: "Modules", href: "/admin/modules" as Route, icon: Blocks },
      { label: "Billing", href: "/admin/billing" as Route, icon: Receipt },
      { label: "Integrations", href: "/admin/integrations" as Route, icon: KeyRound },
      { label: "Enquiries", href: "/admin/enquiries" as Route, icon: Inbox },
    ];
  }
  const slug = area.school.slug;
  const links: NavLink[] = [];
  for (const item of SCHOOL_NAV) {
    if (item.views) {
      const views = item.views.filter((v) => allowed(area, v.permission));
      const [first] = views;
      if (!first) continue;
      links.push({
        label: views.length > 1 ? item.label : first.label,
        href: schoolPath(slug, first.segment),
        icon: views.length > 1 ? item.icon : first.icon,
        activePrefixes: views.map((v) => schoolPath(slug, v.segment)),
        section: item.section,
      });
      continue;
    }
    if (!allowed(area, item.permission) || (item.hideWith && allowed(area, item.hideWith))) continue;
    links.push({
      label: item.label,
      href: schoolPath(slug, item.segment),
      icon: item.icon,
      exact: item.segment === "",
      section: item.section,
    });
  }
  const [firstPage] = settingsPages(slug, area);
  // Highlight Settings for every settings page, whichever one it opens on.
  if (firstPage)
    links.push({
      label: "Settings",
      href: firstPage.href,
      icon: Settings,
      activePrefixes: [schoolPath(slug, "settings")],
      section: "Administration",
    });
  return links;
}

/** Whether `pathname` is this link's page or one under it. */
export function linkMatches(link: NavLink, pathname: string): boolean {
  if (link.exact) return pathname === link.href;
  return [link.href, ...(link.activePrefixes ?? [])].some(
    (base) => pathname === base || pathname.startsWith(`${base}/`),
  );
}

/** The current link: the most specific match, when links nest (/admin and /admin/billing). */
export function currentLink(links: NavLink[], pathname: string): NavLink | undefined {
  const depth = (link: NavLink) =>
    Math.max(
      ...[link.href, ...(link.activePrefixes ?? [])]
        .filter((b) => pathname === b || pathname.startsWith(`${b}/`))
        .map((b) => b.length),
      link.exact ? link.href.length : 0,
    );
  return links.filter((l) => linkMatches(l, pathname)).sort((a, b) => depth(b) - depth(a))[0];
}

/** The icon of each section's row. */
export const SECTION_ICONS: Record<NavSection, LucideIcon> = {
  Academics: NotebookPen,
  Finance: Coins,
  People: ContactRound,
  Operations: Warehouse,
  Administration: SlidersHorizontal,
};

/** Consecutive links that share a section, in order; links without a section lead. */
export interface NavGroup {
  section?: NavSection;
  links: NavLink[];
}

export function navGroups(links: NavLink[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const link of links) {
    const last = groups[groups.length - 1];
    if (last && last.section === link.section) last.links.push(link);
    else groups.push({ section: link.section, links: [link] });
  }
  return groups;
}

/** Up to this many links, the whole list fits a laptop screen and is shown at once, under its section names. */
const FITS_AT_ONCE = 12;

/** A section of a long sidebar: one row, with its pages unfolding under it. */
export interface NavFold {
  section: NavSection;
  icon: LucideIcon;
  links: NavLink[];
}

/**
 * The rows of a long list, in order: a link, or a section that unfolds. Empty when the whole list fits at once. A
 * section with a single page does not unfold: its page is a row itself.
 */
export function navRows(links: NavLink[]): (NavLink | NavFold)[] {
  if (links.length <= FITS_AT_ONCE) return [];
  return navGroups(links).flatMap((g): (NavLink | NavFold)[] =>
    g.section && g.links.length > 1
      ? [{ section: g.section, icon: SECTION_ICONS[g.section], links: g.links }]
      : g.links,
  );
}

export function isFold(row: NavLink | NavFold): row is NavFold {
  return "links" in row;
}

/**
 * Fees' pages, shared by the Fees layout and quick find. Those used every day are `main` and stand as tabs; the rest
 * are under More (2026-12-29, the founder's choice). Addresses never change.
 */
export function feesPages(slug: string, access: Access): SectionPage[] {
  const path = (rest: string) => schoolPath(slug, rest);
  return [
    {
      label: "Payments",
      href: path("fees/payments"),
      also: [path("fees/receipts"), path("fees/offline-payments")],
      main: true,
    },
    { label: "Owing", href: path("fees/owing"), main: true },
    { label: "Families", href: path("fees/families"), main: true },
    { label: "Fees by level", href: path("fees"), main: true },
    { label: "Reports", href: path("fees/reports"), main: true },
    { label: "Mobile Money", href: path("fees/mobile-money"), also: [path("fees/mobile-money")] },
    { label: "Accounts", href: path("fees/accounts"), also: [path("fees/opening-balances")] },
    { label: "Fee items", href: path("fees/items") },
    ...(allowed(access, "forecasting.view") ? [{ label: "Forecast", href: path("fees/forecast") }] : []),
    { label: "Refunds and approvals", href: path("fees/approvals") },
    ...(allowed(access, "finance_checks.review") ? [{ label: "Checks", href: path("fees/checks") }] : []),
    { label: "Closing", href: path("fees/closing") },
  ];
}

/** A page quick find can open. */
export interface QuickPage {
  label: string;
  href: Route;
  icon: LucideIcon;
  /** Where it sits, shown under it ("Fees", "Settings", "Academics"). */
  context?: string;
  /** Other words people use for it. */
  keywords?: string;
}

/** Other words for pages, by the last part of their address. */
const KEYWORDS: Record<string, string> = {
  "": "command center overview dashboard summary",
  insights: "analysis trends results",
  assistant: "ai ask question",
  announcements: "news notices notice sms broadcast message",
  events: "calendar programme diary",
  "events/past": "previous events",
  "events/forms": "consent permission slips",
  students: "pupils learners children kids",
  admissions: "applications enquiries enrolment new students",
  classes: "levels forms streams",
  "students/cards": "student identity card print qr lost",
  timetable: "lessons periods schedule",
  attendance: "register roll call absent present",
  assessment: "marks scores grades exams results report cards",
  "early-warning": "at risk support plans",
  fees: "fee structure levels billing",
  "fees/payments": "receipts collections money paid",
  "fees/offline-payments": "no internet offline payments",
  "fees/mobile-money": "momo mtn telecel airteltigo prompts",
  "fees/accounts": "balances students accounts statements",
  "fees/owing": "debtors arrears defaulters outstanding owed reminders",
  "fees/families": "siblings guardians parents discounts",
  "fees/items": "charges fee items",
  "fees/reports": "fee reports billed collected aged debt",
  "fees/forecast": "projection prediction",
  "fees/approvals": "refunds discounts approve",
  "fees/checks": "fraud audit duplicates",
  "fees/closing": "close books period lock",
  finance: "expenses bank income spending accounts",
  payroll: "salaries wages payslips pay",
  staff: "teachers employees hr workers",
  leave: "absence holiday time off",
  safeguarding: "child protection concerns welfare",
  visitors: "sign in guests security",
  pickup: "collection release collectors",
  transport: "bus routes riders",
  "transport/trips": "bus trips",
  inventory: "stock assets store supplies",
  "inventory/maintenance": "repairs faults",
  library: "books loans borrowing",
  boarding: "hostel dormitory houses exeat",
  members: "users staff accounts roles invitations",
  settings: "school profile logo",
  "settings/calendar": "terms academic year holidays",
  "settings/messages": "sms reminders templates",
  plan: "subscription billing invoice sms usage",
  campuses: "sites branches",
  "settings/security": "two-step verification 2fa",
  "settings/export": "download csv",
  audit: "history log changes activity",
};

/**
 * Every page this person may open, for quick find (Ctrl+K): the sidebar's links (each page of a grouped link on its
 * own), Fees' views, a few sub-pages, and the Settings tabs. Built from the same rules as the sidebar, so it never
 * offers a page the person cannot open.
 */
export function quickFindPages(area: ShellArea): QuickPage[] {
  if (area.kind === "platform")
    return navLinks(area).map((l) => ({ label: l.label, href: l.href, icon: l.icon, context: "Platform" }));
  const slug = area.school.slug;
  const base = schoolPath(slug);
  const keywordsFor = (href: string) => KEYWORDS[href.slice(base.length).replace(/^\//, "")];
  const pages: QuickPage[] = [];
  const add = (label: string, href: Route, icon: LucideIcon, context?: string) =>
    pages.push({ label, href, icon, context, keywords: keywordsFor(href) });

  for (const item of SCHOOL_NAV) {
    if (item.views) {
      for (const v of item.views)
        if (allowed(area, v.permission))
          add(v.label, schoolPath(slug, v.segment), item.icon, item.section ?? item.label);
      continue;
    }
    if (!allowed(area, item.permission) || (item.hideWith && allowed(area, item.hideWith))) continue;
    if (item.segment === "fees") {
      for (const page of feesPages(slug, area)) add(page.label, page.href, item.icon, "Fees");
      if (allowed(area, "payments.record"))
        add("Take payments offline", schoolPath(slug, "fees/offline-payments"), item.icon, "Fees");
      continue;
    }
    add(item.label, schoolPath(slug, item.segment), item.icon, item.section);
  }
  if (allowed(area, "students.manage"))
    pages.push({
      label: "Add student",
      href: `${schoolPath(slug, "students")}?add=1` as Route,
      icon: UserPlus,
      context: "Students",
      keywords: "new register enrol admit pupil",
    });
  if (allowed(area, "cards.manage")) add("ID cards", schoolPath(slug, "students/cards"), IdCard, "Students");
  if (allowed(area, "events.view"))
    add("Past events", schoolPath(slug, "events/past"), CalendarDays, "Events");
  if (allowed(area, "consent.view"))
    add("Consent forms", schoolPath(slug, "events/forms"), CalendarDays, "Events");
  for (const page of settingsPages(slug, area))
    add(page.label === "Profile" ? "School profile" : page.label, page.href, Settings, "Settings");
  return pages;
}

export function areaTitle(area: ShellArea): string {
  return area.kind === "platform" ? "EduBridge Platform" : area.school.name;
}

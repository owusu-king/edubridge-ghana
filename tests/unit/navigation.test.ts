import { describe, expect, it } from "vitest";
import {
  currentLink,
  defaultOpenSections,
  feesGroups,
  groupedViews,
  navLinks,
  quickFindPages,
  settingsGroups,
  type ShellArea,
} from "@/components/shell/navigation";
import { FEATURES } from "@/lib/plan";
import { NO_NAV_PREFS, parseNavPrefs, sectionOpen, withSection } from "@/lib/nav-prefs";
import type { Role } from "@/server/authz/permissions";

const school = (roles: Role[], features = [...FEATURES]): Extract<ShellArea, { kind: "school" }> => ({
  kind: "school",
  school: { slug: "kpone-ridge", name: "Kpone Ridge" },
  schools: [],
  roles,
  features,
});

const labels = (area: ShellArea) => navLinks(area).map((l) => l.label);

describe("sidebar links (2026-12-01)", () => {
  it("puts Visitors and Pickup behind Gate, and Announcements and Events behind Communication", () => {
    const owner = labels(school(["owner"]));
    expect(owner).toContain("Gate");
    expect(owner).toContain("Communication");
    for (const gone of ["Visitors", "Pickup", "Announcements", "Events"]) expect(owner).not.toContain(gone);
  });

  it("names a grouped link after its only page when the person may open just one", () => {
    // Teachers see events but do not post announcements.
    const teacher = navLinks(school(["teacher"]));
    const events = teacher.find((l) => String(l.href) === "/s/kpone-ridge/events");
    expect(events?.label).toBe("Events");
    expect(teacher.map((l) => l.label)).not.toContain("Communication");
  });

  it("leaves a grouped link out when none of its pages are in the plan", () => {
    const features = FEATURES.filter((f) => f !== "visitors_pickup");
    expect(labels(school(["owner"], features))).not.toContain("Gate");
  });

  it("makes the grouped link current on each of its pages, and the most specific link current", () => {
    const links = navLinks(school(["owner"]));
    expect(currentLink(links, "/s/kpone-ridge/pickup/123")?.label).toBe("Gate");
    expect(currentLink(links, "/s/kpone-ridge/events/forms")?.label).toBe("Communication");
    expect(currentLink(links, "/s/kpone-ridge")?.label).toBe("Command Center");
    expect(currentLink(links, "/s/kpone-ridge/settings/security")?.label).toBe("Settings");
    expect(currentLink(links, "/s/kpone-ridge/plan/paid")?.label).toBe("Plan");
    expect(currentLink(links, "/s/kpone-ridge/fees/owing")?.label).toBe("Fees");
  });

  it("lists a grouped link's pages for its in-page switch, by permission", () => {
    expect(groupedViews("Communication", "kpone-ridge", school(["owner"])).map((v) => v.label)).toEqual([
      "Announcements",
      "Events",
    ]);
    expect(groupedViews("Communication", "kpone-ridge", school(["teacher"])).map((v) => v.label)).toEqual([
      "Events",
    ]);
  });
});

describe("sections that start open", () => {
  it("opens only the role's own sections for a long list", () => {
    const area = school(["bursar"]);
    const links = navLinks(area);
    const open = defaultOpenSections(area.roles, links);
    expect(open.has("Finance")).toBe(true);
    const owner = school(["owner"]);
    const ownerOpen = defaultOpenSections(owner.roles, navLinks(owner));
    expect(ownerOpen.has("Finance")).toBe(true);
    expect(ownerOpen.has("Academics")).toBe(false);
    expect(ownerOpen.has("Operations")).toBe(false);
    expect(ownerOpen.has("People")).toBe(false);
  });

  it("opens every section when the list is short enough to fit", () => {
    const librarian = school(["librarian"]);
    const links = navLinks(librarian);
    expect(links.length).toBeLessThanOrEqual(12);
    const sections = new Set(links.flatMap((l) => (l.section ? [l.section] : [])));
    expect(defaultOpenSections(librarian.roles, links)).toEqual(sections);
  });

  it("keeps a teacher's classroom work open and folds the rest", () => {
    const teacher = school(["teacher"]);
    const open = defaultOpenSections(teacher.roles, navLinks(teacher));
    expect(open.has("Academics")).toBe(true);
    expect(open.has("Operations")).toBe(false);
  });
});

describe("sidebar choices cookie", () => {
  it("reads what was stored and ignores anything unexpected", () => {
    const stored = encodeURIComponent(
      JSON.stringify({ open: ["Academics"], closed: ["Finance"], rail: true }),
    );
    expect(parseNavPrefs(stored)).toEqual({ open: ["Academics"], closed: ["Finance"], rail: true });
    expect(parseNavPrefs("not json")).toEqual(NO_NAV_PREFS);
    expect(parseNavPrefs(encodeURIComponent('{"open":["<script>"],"rail":"yes"}'))).toEqual(NO_NAV_PREFS);
    expect(parseNavPrefs(undefined)).toEqual(NO_NAV_PREFS);
  });

  it("lets the person's choice override the default, and keeps one choice per section", () => {
    let prefs = withSection(NO_NAV_PREFS, "Operations", true);
    expect(sectionOpen(prefs, "Operations", false)).toBe(true);
    prefs = withSection(prefs, "Operations", false);
    expect(prefs).toEqual({ open: [], closed: ["Operations"], rail: false });
    expect(sectionOpen(prefs, "Operations", true)).toBe(false);
    expect(sectionOpen(prefs, "Finance", true)).toBe(true);
  });
});

describe("quick find pages", () => {
  const hrefs = (area: ShellArea) => quickFindPages(area).map((p) => p.href);

  it("offers Fees' views and Settings tabs to those who may open them", () => {
    const owner = hrefs(school(["owner"]));
    expect(owner).toContain("/s/kpone-ridge/fees/owing");
    expect(owner).toContain("/s/kpone-ridge/audit");
    expect(owner).toContain("/s/kpone-ridge/settings/security");
    expect(owner).toContain("/s/kpone-ridge/pickup");
  });

  it("never offers a page the person cannot open", () => {
    const teacher = hrefs(school(["teacher"]));
    expect(teacher.some((h) => h.includes("/fees"))).toBe(false);
    expect(teacher.some((h) => h.endsWith("/audit") || h.endsWith("/campuses"))).toBe(false);
    expect(teacher).not.toContain("/s/kpone-ridge/announcements");
  });

  it("finds pages by the words people use for them", () => {
    const owing = quickFindPages(school(["bursar"])).find(
      (p) => String(p.href) === "/s/kpone-ridge/fees/owing",
    );
    expect(owing?.keywords).toMatch(/debtors/);
    expect(owing?.context).toBe("Fees · Balances");
  });

  it("matches the Fees tabs used by the Fees page", () => {
    const groups = feesGroups("kpone-ridge", school(["headteacher"]));
    expect(groups.map((g) => g.label)).toEqual([
      "Payments",
      "Balances",
      "Fee structure",
      "Reports",
      "Controls",
    ]);
  });
});

describe("Settings tabs (2026-12-02)", () => {
  const tabs = (roles: Role[]) =>
    settingsGroups("kpone-ridge", school(roles)).map((g) => [g.label, g.views.map((v) => v.label)]);

  it("groups the proprietor's settings into a few tabs, with Campuses, Plan and Audit log gone to Administration", () => {
    expect(tabs(["owner"])).toEqual([
      ["School", ["Profile", "Calendar"]],
      ["Preferences", ["Attendance", "Messages", "Assistant"]],
      ["Security and privacy", ["Security", "Safeguarding", "Support access"]],
      ["Data export", ["Data export"]],
    ]);
    expect(labels(school(["owner"]))).toEqual(
      expect.arrayContaining(["Campuses", "Plan", "Audit log", "Settings"]),
    );
  });

  it("names a tab after its page when the person may open only one, and leaves out tabs with none", () => {
    expect(tabs(["headteacher"]).map(([label]) => label)).toEqual(["Calendar", "Attendance"]);
    expect(tabs(["teacher"])).toEqual([]);
  });
});

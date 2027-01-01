import { describe, expect, it } from "vitest";
import {
  currentLink,
  feesPages,
  groupedViews,
  isFold,
  navGroups,
  navLinks,
  navRows,
  quickFindPages,
  settingsPages,
  type ShellArea,
} from "@/components/shell/navigation";
import { splitPages } from "@/components/ui/section-pages";
import { FEATURES } from "@/lib/plan";
import { NO_NAV_PREFS, parseNavPrefs } from "@/lib/nav-prefs";
import { ROLES, type Role } from "@/server/authz/permissions";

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
    expect(currentLink(links, "/s/kpone-ridge")?.label).toBe("Home");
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

describe("sidebar rows (2026-12-31)", () => {
  const shown = (area: ShellArea) =>
    navRows(navLinks(area)).map((row) => (isFold(row) ? `${row.section} (${row.links.length})` : row.label));

  it("lists the pages outside any section, then each section of a long list as one row", () => {
    expect(shown(school(["owner"])).map((row) => row.replace(/ \(\d+\)$/, ""))).toEqual([
      "Home",
      "Insights",
      "Assistant",
      "Communication",
      "Academics",
      "Finance",
      "People",
      "Operations",
      "Administration",
    ]);
  });

  it("shows a list short enough to fit whole", () => {
    const links = navLinks(school(["librarian"]));
    expect(links.length).toBeLessThanOrEqual(12);
    expect(navRows(links)).toEqual([]);
  });

  it("never folds away a single page, and keeps every page once, in order", () => {
    for (const role of ROLES) {
      const links = navLinks(school([role]));
      const rows = navRows(links);
      if (rows.length === 0) continue;
      for (const row of rows) if (isFold(row)) expect(row.links.length).toBeGreaterThan(1);
      expect(rows.flatMap((row) => (isFold(row) ? row.links : [row]))).toEqual(links);
    }
  });

  it("keeps every link in one group, in order", () => {
    const links = navLinks(school(["owner"]));
    expect(navGroups(links).flatMap((g) => g.links)).toEqual(links);
  });
});

describe("sidebar choices cookie", () => {
  it("reads what was stored and ignores anything unexpected", () => {
    // Sections opened or closed by hand were kept until 2026-12-29; browsers may still hold them.
    const stored = encodeURIComponent(JSON.stringify({ open: ["Academics"], rail: true, search: true }));
    expect(parseNavPrefs(stored)).toEqual({ rail: true, search: true });
    expect(parseNavPrefs("not json")).toEqual(NO_NAV_PREFS);
    expect(parseNavPrefs(encodeURIComponent('{"rail":"yes"}'))).toEqual(NO_NAV_PREFS);
    expect(parseNavPrefs(undefined)).toEqual(NO_NAV_PREFS);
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
    expect(owing?.context).toBe("Fees");
  });
});

describe("tabs and the More menu (2026-12-29)", () => {
  const split = (pages: ReturnType<typeof feesPages>) => {
    const { tabs, more } = splitPages(pages);
    return [tabs.map((p) => p.label), more.map((p) => p.label)];
  };
  const fees = (role: Role) => split(feesPages("kpone-ridge", school([role])));
  const settings = (role: Role) => split(settingsPages("kpone-ridge", school([role])));

  it("gives the everyday Fees pages a tab and puts the rest under More", () => {
    expect(fees("owner")).toEqual([
      ["Payments", "Owing", "Families", "Fees by level", "Reports"],
      ["Mobile Money", "Accounts", "Fee items", "Forecast", "Refunds and approvals", "Checks", "Closing"],
    ]);
    expect(fees("headteacher")[1]).not.toContain("Checks");
  });

  it("does the same for the proprietor's settings, without Campuses, Plan and Audit log", () => {
    expect(settings("owner")).toEqual([
      ["Profile", "Calendar", "Attendance", "Messages", "Security"],
      ["Assistant", "Safeguarding", "Support access", "Data export"],
    ]);
    expect(labels(school(["owner"]))).toEqual(
      expect.arrayContaining(["Campuses", "Plan", "Audit log", "Settings"]),
    );
  });

  it("shows a few pages as tabs only, and never a menu of one", () => {
    expect(settings("headteacher")).toEqual([["Calendar", "Attendance"], []]);
    expect(settings("teacher")).toEqual([[], []]);
    for (const role of ROLES)
      for (const [, more] of [fees(role), settings(role)]) expect(more).not.toHaveLength(1);
  });
});

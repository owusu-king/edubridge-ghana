import type { Route } from "next";
import { schoolPath } from "@/lib/routes";
import { studentTabs, type StudentTab } from "@/lib/student-tabs";
import type { ShellArea } from "./navigation";

/** A part of the page picked with "Point at something": what it is called, and where it leads if it is a link. */
export interface Pointed {
  name: string;
  href: string | null;
}

export interface PointedMatch {
  label: string;
  /** Under it: what it belongs to. */
  context: string;
  href: Route;
  /** Which part of a student's page it is. */
  tab?: StudentTab;
}

const LONGEST = 48;

/** The first line of some text, cut to fit a chip. */
function firstLine(text: string | null | undefined): string {
  const line = (text ?? "").trim().split("\n")[0]!.replace(/\s+/g, " ").trim();
  return line.length > LONGEST ? `${line.slice(0, LONGEST - 1)}…` : line;
}

/** What was pointed at: the link it is in, else the main link of its table row or list item, else its own words. */
export function readPointed(element: Element): Pointed | null {
  const link =
    element.closest<HTMLAnchorElement>("a[href]") ??
    element.closest("tr, li")?.querySelector<HTMLAnchorElement>("a[href]") ??
    null;
  const words = (e: Element) =>
    firstLine((e as HTMLElement).innerText) || firstLine(e.getAttribute("aria-label"));
  const name = (link && words(link)) || words(element.closest("button") ?? element);
  if (!name) return null;
  const href = link?.getAttribute("href") ?? null;
  // Pages of this app only: not a phone number, another site or a place on this page.
  return { name, href: href && /^\/(?!\/)/.test(href) ? href : null };
}

/** Where a picked link can take this person: a student's page and its parts, or simply the link itself. */
export function pointedMatches(pointed: Pointed, area: ShellArea): PointedMatch[] {
  if (!pointed.href) return [];
  if (area.kind === "school") {
    const students = schoolPath(area.school.slug, "students/");
    const id = pointed.href.startsWith(students)
      ? pointed.href.slice(students.length).match(/^[0-9a-f-]{36}(?=$|\?)/)?.[0]
      : undefined;
    if (id)
      return studentTabs(area).map((tab) =>
        tab.id === "overview"
          ? { label: pointed.name, context: "Student", href: `${students}${id}` as Route }
          : {
              label: tab.label,
              context: pointed.name,
              href: `${students}${id}?view=${tab.id}` as Route,
              tab: tab.id,
            },
      );
  }
  return [{ label: pointed.name, context: "Open", href: pointed.href as Route }];
}

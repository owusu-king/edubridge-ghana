import type { Route } from "next";
import { can, ROLE_LABELS, ROLES, type Permission, type Role } from "@/server/authz/permissions";
import type { SetupPath, SetupStep } from "@/lib/setup";
import { schoolPath } from "@/lib/routes";

interface StepInfo {
  title: string;
  why: string;
  action: string;
  segment: string;
  permission: Permission;
}

/** What each setup step is, why it matters, and where it is done. */
export const STEP_INFO: Record<SetupStep, StepInfo> = {
  calendar: {
    title: "Set up the calendar",
    why: "Billing, registers and report cards follow the current term.",
    action: "Open the calendar",
    segment: "settings/calendar",
    permission: "academics.manage",
  },
  classes: {
    title: "Add levels and classes",
    why: "Add Ghana's levels, Creche to JHS 3, in one step, then your classes.",
    action: "Open classes",
    segment: "classes",
    permission: "academics.manage",
  },
  teachers: {
    title: "Assign class teachers",
    why: "They take registers and enter marks. Invite them, then choose each class's teacher.",
    action: "Open members",
    segment: "members",
    permission: "members.manage",
  },
  students: {
    title: "Add students",
    why: "Import a spreadsheet or add students one at a time.",
    action: "Import students",
    segment: "students/import",
    permission: "students.manage",
  },
  guardians: {
    title: "Add guardians' phone numbers",
    why: "Fee reminders and the parent view use these numbers.",
    action: "Open students",
    segment: "students",
    permission: "students.manage",
  },
  fees: {
    title: "Set fees and bill the term",
    why: "Set each level's fees, then bill everyone in one step.",
    action: "Open fees",
    segment: "fees",
    permission: "fees.manage",
  },
  balances: {
    title: "Bring in old balances",
    why: "What each family owed or had paid ahead, matched by admission number.",
    action: "Import balances",
    segment: "fees/opening-balances",
    permission: "fees.manage",
  },
  assessment: {
    title: "Choose report card subjects",
    why: "Add Ghana's curriculum subjects and grading in one step.",
    action: "Open assessment setup",
    segment: "assessment/setup",
    permission: "academics.manage",
  },
};

const STAFF: readonly Role[] = ROLES.filter((r) => r !== "parent" && r !== "student");

/** "Proprietor or Accountant": the roles that can do a step. */
export function whoCan(permission: Permission): string {
  const labels = STAFF.filter((r) => can([r], permission)).map((r) => ROLE_LABELS[r]);
  return labels.length <= 1 ? (labels[0] ?? "") : `${labels.slice(0, -1).join(", ")} or ${labels.at(-1)}`;
}

/** How the steps read for a school moving from another system, where they differ (2026-11-19). */
const SWITCH_INFO: Partial<Record<SetupStep, Partial<StepInfo>>> = {
  classes: {
    why: "Name classes as in your old system (such as Basic 4A), so the import can match them.",
  },
  students: {
    title: "Import your student list",
    why: "Upload your old list. Columns are matched and every row is checked before saving.",
  },
  guardians: {
    why: "Students without a guardian's number are listed here. Fee reminders and the parent view need them.",
  },
  fees: {
    why: "Set each level's fees, then bill everyone in one step. Old balances join the first bill.",
  },
  teachers: {
    title: "Bring in your staff",
    why: "Import your staff list, then invite those who sign in and choose class teachers.",
  },
};

export function stepInfo(step: SetupStep, path: SetupPath = "fresh"): StepInfo {
  return path === "switch" ? { ...STEP_INFO[step], ...SWITCH_INFO[step] } : STEP_INFO[step];
}

export const stepHref = (slug: string, step: SetupStep): Route => schoolPath(slug, STEP_INFO[step].segment);

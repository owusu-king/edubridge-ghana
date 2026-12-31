import { allowed, type Access } from "@/server/authz/permissions";

export type StudentTab = "overview" | "fees" | "messages" | "records";

/** The parts of a student's page this person may open, in order. Each tab's data checks permission again. */
export function studentTabs(access: Access): { id: StudentTab; label: string }[] {
  const records = ["students.manage", "students.view_all", "students.medical", "cards.manage"] as const;
  return [
    { id: "overview", label: "Overview" },
    ...(allowed(access, "fees.view") ? [{ id: "fees", label: "Fees" } as const] : []),
    ...(allowed(access, "students.view_all") ? [{ id: "messages", label: "Messages" } as const] : []),
    ...(records.some((p) => allowed(access, p)) ? [{ id: "records", label: "Records" } as const] : []),
  ];
}

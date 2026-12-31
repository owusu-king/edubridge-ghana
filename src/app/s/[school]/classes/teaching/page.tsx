import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { ChoiceForm } from "@/components/ui/action-forms";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { listTeacherOptions } from "@/server/academics/classes";
import { getTeachingOverview } from "@/server/assessment/teaching";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { assignSubjectTeacherAction, removeSubjectTeacherAction, saveTeachingModelAction } from "./actions";
import { AssignSubjectTeacherDialog } from "./assign-form";

export const metadata: Metadata = { title: "Teaching" };

const MODELS = [
  {
    value: "class",
    label: "Class teachers",
    description: "Each enters every subject for their class.",
  },
  {
    value: "subject",
    label: "Subject teachers",
    description:
      "Each enters their own subjects. Class teachers keep registers, remarks, report cards and unassigned subjects.",
  },
];

/** How teachers are assigned in this school, and who teaches which subject in which class. */
export default async function TeachingPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "classes.view")) notFound();
  const canManage = allowed(ctx, "academics.manage");
  const slug = ctx.tenant.slug;
  const [overview, teachers] = await Promise.all([
    getTeachingOverview(db(), ctx),
    canManage ? listTeacherOptions(db(), ctx) : Promise.resolve([]),
  ]);
  // One teacher, one subject, every class they teach it in: grouped so nothing reads as duplicated.
  const groups = new Map<
    string,
    { teacherName: string; subjectName: string; rows: typeof overview.assignments }
  >();
  for (const a of overview.assignments) {
    const key = `${a.membershipId}:${a.subjectId}`;
    const group = groups.get(key) ?? { teacherName: a.teacherName, subjectName: a.subjectName, rows: [] };
    group.rows.push(a);
    groups.set(key, group);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Teaching"
        back={{ href: schoolPath(slug, "classes"), label: "Classes" }}
        actions={
          canManage && (
            <AssignSubjectTeacherDialog
              action={assignSubjectTeacherAction.bind(null, slug)}
              teachers={teachers.map((t) => ({ value: t.membershipId, label: t.name }))}
              subjects={overview.subjects.map((s) => ({ value: s.id, label: s.name }))}
              classes={overview.classes.map((c) => ({
                value: c.id,
                label: c.name,
                subjectIds: c.subjectIds,
              }))}
              taken={overview.assignments.map((a) => ({
                classId: a.classId,
                subjectId: a.subjectId,
                teacher: a.teacherName,
              }))}
            />
          )
        }
      />

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Section title="Who enters marks">
          {canManage ? (
            <ChoiceForm
              action={saveTeachingModelAction.bind(null, slug)}
              name="teachingModel"
              label="Teaching model"
              value={overview.model}
              options={MODELS}
            />
          ) : (
            <p className="text-base text-ink-2">
              {MODELS.find((m) => m.value === overview.model)?.description}
            </p>
          )}
        </Section>

        <Section
          title="Subject teachers"
          description={
            overview.model === "subject"
              ? "One teacher per subject in each class."
              : "Not used while class teachers enter all marks."
          }
        >
          {groups.size === 0 ? (
            <EmptyState
              icon={<Users />}
              title="No subject teachers yet"
              description={
                overview.subjects.length === 0
                  ? "Set up subjects in Assessment, Setup first."
                  : "Assign teachers to subjects and classes."
              }
            />
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Subject teachers</caption>
                <THead>
                  <tr>
                    <TH>Teacher</TH>
                    <TH>Subject</TH>
                    <TH className="hidden sm:table-cell">Classes</TH>
                    {canManage && (
                      <TH>
                        <span className="sr-only">Actions</span>
                      </TH>
                    )}
                  </tr>
                </THead>
                <TBody>
                  {[...groups.values()].map((g) => (
                    <TR key={`${g.teacherName}:${g.subjectName}`}>
                      <TD>
                        <span className="font-medium text-ink">{g.teacherName}</span>
                        <span className="block text-sm text-ink-3 sm:hidden">
                          {g.rows.map((r) => r.className).join(", ")}
                        </span>
                      </TD>
                      <TD>{g.subjectName}</TD>
                      <TD className="hidden sm:table-cell">{g.rows.map((r) => r.className).join(", ")}</TD>
                      {canManage && (
                        <TD className="w-px text-right">
                          <RowActionMenu
                            label={`More actions for ${g.teacherName}, ${g.subjectName}`}
                            items={g.rows.map((r) => ({
                              label: `Remove from ${r.className}`,
                              danger: true,
                              action: removeSubjectTeacherAction.bind(null, slug, r.id),
                            }))}
                          />
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      </div>
    </div>
  );
}

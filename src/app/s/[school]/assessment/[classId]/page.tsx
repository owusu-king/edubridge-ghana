import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState, PageBar, PageHeader } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { getClassOverview } from "@/server/assessment/report-cards";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { ordinal } from "@/lib/assessment";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { printAction, publishAction } from "../actions";
import { PrintDialog, PublishDialog } from "../assessment-controls";
import { chooseTerm, termQuery } from "@/web/terms";

export const metadata: Metadata = { title: "Class assessment" };

const STATUS = {
  none: { label: "Draft", tone: "neutral" },
  draft: { label: "Draft", tone: "neutral" },
  published: { label: "Published", tone: "positive" },
} as const;

export default async function ClassAssessmentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ term?: string; view?: string }>;
}) {
  const [{ school, classId }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "assessment.enter")) notFound();
  const slug = ctx.tenant.slug;
  const { term } = await chooseTerm(ctx, search.term);
  if (!term) notFound();
  const overview = await getClassOverview(db(), ctx, term.id, classId);
  if (!overview) notFound();
  const { cls, subjects, students, showPositions } = overview;
  const q = termQuery(term.id);
  const base = schoolPath(slug, `assessment/${cls.id}`);
  const drafts = students.filter((s) => s.status !== "published");
  const incomplete = drafts.filter((s) => s.result.graded < s.result.subjectCount).length;
  // JHS on the 1–9 scale: the BECE-style aggregate (best six), lower is better.
  const showAggregate = students.some((s) => s.result.aggregate !== null);
  const published = students.length - drafts.length;
  const canPublish = allowed(ctx, "reports.publish");
  // Teachers come to enter marks; those who publish come for the report cards.
  const view =
    search.view === "marks" || search.view === "cards" ? search.view : canPublish ? "cards" : "marks";

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: `${schoolPath(slug, "assessment")}${q}`, label: "All classes" }}
        title={cls.name}
        description={[
          term.label,
          overview.componentsLabel,
          cls.classTeacherName && `Class teacher ${cls.classTeacherName}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
      <PageBar
        actions={
          view === "cards" && (
            <>
              {published > 0 && (
                <PrintDialog
                  action={printAction.bind(null, slug, term.id, [cls.id])}
                  label={`${cls.name} report cards`}
                  count={published}
                />
              )}
              {canPublish && drafts.length > 0 && subjects.length > 0 && (
                <PublishDialog
                  action={publishAction.bind(null, slug, term.id, cls.id, null)}
                  title={`Publish ${cls.name} report cards`}
                  ready={drafts.length - incomplete}
                  incomplete={incomplete}
                />
              )}
            </>
          )
        }
      >
        <Views
          label={`${cls.name} assessment`}
          views={[
            { id: "marks", label: "Marks", href: `${base}${q}&view=marks` },
            { id: "cards", label: "Report cards", href: `${base}${q}&view=cards` },
          ]}
          current={view}
        />
        <p className="text-sm text-ink-3 tabular-nums">
          {view === "cards"
            ? `${published} of ${students.length} published`
            : subjects.length > 0 &&
              `${subjects.filter((x) => x.complete === x.takers).length} of ${subjects.length} subjects complete`}
        </p>
      </PageBar>

      {view === "marks" ? (
        subjects.length === 0 ? (
          <EmptyState
            title="No subjects yet"
            description={
              allowed(ctx, "academics.manage")
                ? `Choose ${cls.levelName}'s subjects in Assessment, Setup.`
                : `The head teacher has not chosen ${cls.levelName}'s subjects yet.`
            }
          />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Score sheets for {cls.name}</caption>
              <THead>
                <tr>
                  <TH>Subject</TH>
                  <TH>Marks</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {subjects.map((subject) => (
                  <TR key={subject.id}>
                    <TD>
                      <span className="font-medium text-ink">{subject.name}</span>
                      {subject.teacher && <span className="block text-sm text-ink-3">{subject.teacher}</span>}
                    </TD>
                    <TD>
                      {students.length === 0 ? (
                        <span className="text-ink-3">No students</span>
                      ) : (
                        <StatusText
                          tone={
                            subject.complete === subject.takers
                              ? "positive"
                              : subject.entered
                                ? "caution"
                                : "neutral"
                          }
                        >
                          {subject.complete} of {subject.takers} students
                        </StatusText>
                      )}
                    </TD>
                    <TD className="text-right">
                      {subject.canEnter ? (
                        <Link
                          href={`${base}/subjects/${subject.id}${q}` as Route}
                          className={buttonStyles("secondary", "sm")}
                          aria-label={`Enter ${subject.name} scores`}
                        >
                          Enter scores
                        </Link>
                      ) : (
                        <span className="text-sm text-ink-3">Subject teacher</span>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        )
      ) : students.length === 0 ? (
        <EmptyState title="No students" description="Place students in this class first." />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Report cards for {cls.name}</caption>
            <THead>
              <tr>
                <TH>Student</TH>
                <TH numeric>Average</TH>
                {showAggregate && (
                  <TH numeric className="hidden sm:table-cell">
                    Aggregate
                  </TH>
                )}
                {showPositions && (
                  <TH numeric className="hidden sm:table-cell">
                    Position
                  </TH>
                )}
                <TH className="hidden md:table-cell">Graded</TH>
                <TH className="hidden md:table-cell">Remarks</TH>
                <TH>Status</TH>
              </tr>
            </THead>
            <TBody>
              {students.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <Link
                      href={`${base}/students/${s.id}${q}` as Route}
                      className="font-medium text-ink hover:text-accent hover:underline"
                    >
                      {s.name}
                    </Link>
                    <span className="block text-sm text-ink-3">{s.admissionNumber}</span>
                  </TD>
                  <TD numeric>
                    {s.result.average !== null ? (
                      s.result.average.toFixed(1)
                    ) : (
                      <span className="text-ink-3">—</span>
                    )}
                  </TD>
                  {showAggregate && (
                    <TD numeric className="hidden sm:table-cell">
                      {s.result.aggregate !== null ? (
                        s.result.aggregate
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </TD>
                  )}
                  {showPositions && (
                    <TD numeric className="hidden sm:table-cell">
                      {s.result.position !== null ? (
                        ordinal(s.result.position)
                      ) : (
                        <span className="text-ink-3">—</span>
                      )}
                    </TD>
                  )}
                  <TD className="hidden md:table-cell">
                    <span className={s.result.graded < s.result.subjectCount ? "text-caution" : undefined}>
                      {s.result.graded} of {s.result.subjectCount}
                    </span>
                  </TD>
                  <TD className="hidden md:table-cell">
                    {[s.hasClassTeacherRemark && "Class teacher", s.hasHeadTeacherRemark && "Head teacher"]
                      .filter(Boolean)
                      .join(", ") || <span className="text-ink-3">None yet</span>}
                  </TD>
                  <TD>
                    <StatusText tone={STATUS[s.status].tone}>{STATUS[s.status].label}</StatusText>
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </div>
  );
}

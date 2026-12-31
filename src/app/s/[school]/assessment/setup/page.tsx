import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BookOpen } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { FormDialog } from "@/components/ui/form-dialog";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { ChoiceForm } from "@/components/ui/action-forms";
import { CURRICULUM_TEMPLATES } from "@/lib/curricula";
import { REPORT_CARD_STYLE_INFO, REPORT_CARD_STYLES } from "@/lib/report-styles";
import { getAssessmentSetup } from "@/server/assessment/setup";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  addSubjectAction,
  resetScaleAction,
  saveScaleAction,
  saveReportStyleAction,
  saveSchemeAction,
  saveTemplateAction,
  setupSubjectsAction,
  updateSubjectAction,
} from "../actions";
import { RestoreGradesDialog, ScaleForm, SchemeForm, SubjectDialog } from "../assessment-controls";
import { TermPicker } from "@/components/term-picker";
import { chooseTerm } from "@/web/terms";

export const metadata: Metadata = { title: "Assessment setup" };

const VIEWS = [
  { id: "subjects", label: "Subjects" },
  { id: "marks", label: "Marks" },
  { id: "grades", label: "Grades" },
  { id: "layout", label: "Template and layout" },
];

export default async function AssessmentSetupPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ term?: string; view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "assessment.enter")) notFound();
  if (!allowed(ctx, "academics.manage")) notFound();
  const slug = ctx.tenant.slug;
  const { terms, term } = await chooseTerm(ctx, search.term);
  if (!term) {
    return (
      <EmptyState
        icon={<BookOpen />}
        title="No terms yet"
        description="Add your academic year and terms first."
        action={
          <Link href={schoolPath(slug, "settings/calendar")} className={buttonStyles("primary")}>
            Set up the calendar
          </Link>
        }
      />
    );
  }
  const setup = await getAssessmentSetup(db(), ctx, term.id);
  if (!setup) notFound();
  const levelOptions = setup.levels.map((l) => ({ id: l.id, name: l.name }));
  const levelName = new Map(setup.levels.map((l) => [l.id, l.name]));
  const { scheme } = setup;
  const base = schoolPath(slug, "assessment/setup");
  const view = VIEWS.find((v) => v.id === search.view)?.id ?? (search.term ? "marks" : "subjects");

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          view === "subjects" &&
          setup.subjects.length > 0 && (
            <SubjectDialog action={addSubjectAction.bind(null, slug)} levels={levelOptions} />
          )
        }
      >
        <Views
          label="Assessment setup"
          views={VIEWS.map((v) => ({ ...v, href: `${base}?view=${v.id}` }))}
          current={view}
        />
        {view === "marks" && <TermPicker action={base} view="marks" terms={terms} termId={term.id} />}
      </PageBar>

      {view === "subjects" && (
        <>
          {setup.levels.length === 0 ? (
            <EmptyState
              icon={<BookOpen />}
              title="No levels yet"
              description="Set up your levels under Classes first."
              action={
                <Link href={schoolPath(slug, "classes")} className={buttonStyles("primary")}>
                  Go to classes
                </Link>
              }
            />
          ) : setup.subjects.length === 0 ? (
            <EmptyState
              icon={<BookOpen />}
              title="No subjects yet"
              description="Start with the GES subjects for your levels, then edit them."
              action={
                <FormDialog
                  trigger="Add the GES subjects"
                  triggerVariant="primary"
                  title="Add the GES subjects"
                  description="KG levels get the four KG learning areas; primary and JHS levels get their curriculum subjects. Lower primary often does not take French or History; remove them per level afterwards."
                  submitLabel="Add subjects"
                  action={setupSubjectsAction.bind(null, slug)}
                />
              }
            />
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Subjects</caption>
                <THead>
                  <tr>
                    <TH>Subject</TH>
                    <TH>Levels</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {setup.subjects.map((subject) => (
                    <TR key={subject.id}>
                      <TD className="font-medium text-ink">{subject.name}</TD>
                      <TD className="text-sm">
                        {subject.levelIds.length === 0 ? (
                          <span className="text-ink-3">No levels</span>
                        ) : subject.levelIds.length === setup.levels.length ? (
                          "Every level"
                        ) : (
                          subject.levelIds
                            .map((id) => levelName.get(id))
                            .filter(Boolean)
                            .join(", ")
                        )}
                      </TD>
                      <TD className="w-px text-right">
                        <SubjectDialog
                          action={updateSubjectAction.bind(null, slug, subject.id)}
                          levels={levelOptions}
                          subject={subject}
                        />
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </>
      )}

      {view === "marks" && (
        <Section title={term.label} description="Parts of each mark and their weights.">
          {scheme.publishedCount > 0 ? (
            <Alert>
              {scheme.publishedCount} report {scheme.publishedCount === 1 ? "card is" : "cards are"}{" "}
              published, so this is locked. Withdraw {scheme.publishedCount === 1 ? "it" : "them"} to change
              it.
            </Alert>
          ) : !scheme.saved ? (
            <p className="text-sm text-ink-3">
              Uses the previous term&apos;s setup until saved or the first mark is entered.
            </p>
          ) : null}
          <div className="max-w-2xl">
            <SchemeForm
              key={term.id}
              action={saveSchemeAction.bind(null, slug, term.id)}
              components={scheme.components}
              showPositions={scheme.showPositions}
              locked={scheme.publishedCount > 0}
            />
          </div>
        </Section>
      )}

      {view === "grades" && (
        <>
          <p className="text-sm text-ink-3">
            The lowest mark for each grade. Published report cards keep their grades.
          </p>
          {setup.scales.length === 0 ? (
            <p className="text-base text-ink-3">Set up levels first.</p>
          ) : (
            <div className="grid items-start gap-6 xl:grid-cols-2">
              {setup.scales.map((scale) => (
                <Section
                  key={scale.stage}
                  title={setup.template.stageLabels[scale.stage]}
                  description={scale.custom ? "Your school's grades" : "Default grades"}
                  aside={
                    scale.custom && (
                      <RestoreGradesDialog
                        action={resetScaleAction.bind(null, slug, scale.stage)}
                        stageLabel={setup.template.stageLabels[scale.stage]}
                      />
                    )
                  }
                >
                  <ScaleForm
                    action={saveScaleAction.bind(null, slug, scale.stage)}
                    stageLabel={setup.template.stageLabels[scale.stage]}
                    bands={scale.bands}
                  />
                </Section>
              ))}
            </div>
          )}
        </>
      )}

      {view === "layout" && (
        <div className="grid items-start gap-6 xl:grid-cols-2">
          <Section title="Starting point" description="Suggests subjects and grades. Yours are not changed.">
            <ChoiceForm
              action={saveTemplateAction.bind(null, slug)}
              name="curriculumTemplate"
              label="Template"
              value={setup.template.id}
              options={CURRICULUM_TEMPLATES.map((t) => ({
                value: t.id,
                label: t.name,
                description: t.description,
              }))}
            />
          </Section>

          <Section title="Report cards" description="Published cards keep their layout.">
            <ChoiceForm
              action={saveReportStyleAction.bind(null, slug)}
              name="reportCardStyle"
              label="Layout"
              value={setup.reportCard.chosen ?? "template"}
              options={[
                {
                  value: "template",
                  label: `From the template (${REPORT_CARD_STYLE_INFO[setup.reportCard.templateStyle].label})`,
                  description: "Follows the template.",
                },
                ...REPORT_CARD_STYLES.map((style) => ({
                  value: style,
                  label: REPORT_CARD_STYLE_INFO[style].label,
                  description: REPORT_CARD_STYLE_INFO[style].description,
                })),
              ]}
            />
          </Section>
        </div>
      )}
    </div>
  );
}

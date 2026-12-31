import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/layout";
import { getScoreSheet } from "@/server/assessment/scores";
import { getElectiveTakers } from "@/server/assessment/electives";
import { allowed } from "@/server/authz/permissions";
import { ElectiveTakersDialog } from "../../../assessment-controls";
import { db } from "@/server/db/client";
import { requireTenant } from "@/web/auth";
import { saveScoresAction, setTakersAction } from "../../../actions";
import { chooseTerm } from "@/web/terms";
import { syncOperationsAction } from "../../../../sync-actions";
import { ScoreSheet } from "./score-sheet";
import { SubjectHeader } from "./subject-header";

export const metadata: Metadata = { title: "Score sheet" };

export default async function ScoreSheetPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string; subjectId: string }>;
  searchParams: Promise<{ term?: string }>;
}) {
  const [{ school, classId, subjectId }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "assessment.enter")) notFound();
  const slug = ctx.tenant.slug;
  const { term } = await chooseTerm(ctx, search.term);
  if (!term) notFound();
  const sheet = await getScoreSheet(db(), ctx, term.id, classId, subjectId);
  if (!sheet) notFound();
  const takers =
    sheet.subject.elective && allowed(ctx, "academics.manage")
      ? await getElectiveTakers(db(), ctx, term.id, classId, subjectId)
      : null;
  const takersDialog = takers && (
    <ElectiveTakersDialog
      action={setTakersAction.bind(null, slug, term.id, sheet.cls.id, sheet.subject.id)}
      subjectName={sheet.subject.name}
      students={takers.students}
      first={sheet.students.length === 0}
    />
  );
  const lockedCount = sheet.students.filter((s) => s.locked).length;

  return (
    <div className="space-y-6">
      <SubjectHeader
        slug={slug}
        cls={sheet.cls}
        subject={sheet.subject}
        term={term}
        view="marks"
        facts={
          lockedCount > 0
            ? `${lockedCount} ${lockedCount === 1 ? "student is" : "students are"} published and locked`
            : undefined
        }
        actions={sheet.students.length > 0 && takersDialog}
      />
      {sheet.students.length === 0 ? (
        <EmptyState
          title={sheet.subject.elective ? "No students chosen" : "No students"}
          description={
            sheet.subject.elective
              ? takers
                ? "Only students chosen here get marks for this elective."
                : "The head teacher chooses who takes this elective."
              : "Place students in this class first."
          }
          action={takersDialog}
        />
      ) : (
        <ScoreSheet
          action={saveScoresAction.bind(null, slug, term.id, sheet.cls.id, sheet.subject.id)}
          version={JSON.stringify(sheet.students.map((s) => [s.scores, s.locked]))}
          components={sheet.components}
          bands={sheet.bands}
          students={sheet.students}
          subjectName={sheet.subject.name}
          sync={{
            school: slug,
            userId: ctx.userId,
            termId: term.id,
            classId: sheet.cls.id,
            subjectId: sheet.subject.id,
            label: `${sheet.subject.name}, ${sheet.cls.name}`,
            action: syncOperationsAction,
          }}
        />
      )}
    </div>
  );
}

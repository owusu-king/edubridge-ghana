import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/ui/layout";
import { COMMENT_MAX, getSubjectComments } from "@/server/assessment/comments";
import { db } from "@/server/db/client";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { chooseTerm } from "@/web/terms";
import { saveCommentsAction } from "../../../../actions";
import { SubjectHeader } from "../subject-header";
import { CommentsForm } from "./comments-form";

export const metadata: Metadata = { title: "Subject comments" };

/** The subject teacher's comment on each student, printed on report cards. */
export default async function SubjectCommentsPage({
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
  const view = await getSubjectComments(db(), ctx, term.id, classId, subjectId);
  if (!view) notFound();

  return (
    <div className="space-y-6">
      <SubjectHeader slug={slug} cls={view.cls} subject={view.subject} term={term} view="comments" />
      {view.students.length === 0 ? (
        <EmptyState title="No students" description="Place students in this class first." />
      ) : (
        <CommentsForm
          action={saveCommentsAction.bind(null, slug, term.id, view.cls.id, view.subject.id)}
          version={JSON.stringify(view.students.map((s) => [s.comment, s.locked]))}
          students={view.students}
          max={COMMENT_MAX}
        />
      )}
    </div>
  );
}

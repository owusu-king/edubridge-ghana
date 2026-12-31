import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { ReportCardView } from "@/components/assessment/report-card-view";
import { Badge } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { PageHeader, Section } from "@/components/ui/layout";
import { getReportCard } from "@/server/assessment/report-cards";
import { db } from "@/server/db/client";
import { formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { publishAction, saveRemarksAction, withdrawAction } from "../../../actions";
import { PublishDialog, RemarksForm, WithdrawMenu } from "../../../assessment-controls";
import { discardDraftAction, draftRemarksAction } from "../../../../drafting-actions";
import { draftingAvailability } from "@/server/drafting/service";
import { chooseTerm, termQuery } from "@/web/terms";

export const metadata: Metadata = { title: "Report card" };

export default async function ReportCardPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string; studentId: string }>;
  searchParams: Promise<{ term?: string }>;
}) {
  const [{ school, classId, studentId }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "assessment.enter")) notFound();
  const slug = ctx.tenant.slug;
  const { term } = await chooseTerm(ctx, search.term);
  if (!term) notFound();
  const report = await getReportCard(db(), ctx, term.id, classId, studentId);
  if (!report) notFound();
  const { snapshot, cls } = report;
  const q = termQuery(term.id);
  const base = schoolPath(slug, `assessment/${cls.id}/students/${report.studentId}`);
  const published = report.status === "published";
  const ungraded = snapshot.subjects.length - snapshot.overall.graded;

  const remarkDrafting = published ? null : await draftingAvailability(db(), ctx, "remarks");
  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: `${schoolPath(slug, `assessment/${cls.id}`)}${q}&view=cards`, label: cls.name }}
        title={snapshot.student.name}
        status={published ? <Badge tone="positive">Published</Badge> : <Badge>Draft</Badge>}
        description={[
          snapshot.student.admissionNumber,
          term.label,
          published &&
            report.publishedAt &&
            `Published ${formatDateTime(report.publishedAt, ctx.tenant.timezone)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <a href={`${base}/pdf${q}`} className={buttonStyles("secondary")}>
              <FileDown aria-hidden="true" />
              {published ? "Download PDF" : "Draft PDF"}
            </a>
            {published && report.canPublish && (
              <WithdrawMenu
                action={withdrawAction.bind(null, slug, term.id, cls.id, report.studentId)}
                name={snapshot.student.name}
              />
            )}
            {!published && report.canPublish && (
              <PublishDialog
                action={publishAction.bind(null, slug, term.id, cls.id, [report.studentId])}
                title={`Publish ${snapshot.student.name}'s report card`}
                trigger="Publish this report card"
                ready={ungraded === 0 ? 1 : 0}
                incomplete={ungraded === 0 ? 0 : 1}
              />
            )}
          </>
        }
      />

      {published ? (
        <>
          <p className="text-sm text-ink-3">
            Locked.{" "}
            {report.canPublish
              ? "Withdraw it (⋯) to make corrections."
              : "Ask the head teacher to withdraw it for corrections."}
          </p>
          <ReportCardView card={snapshot} />
        </>
      ) : (
        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <ReportCardView card={snapshot} />
          <Section level={3} title="Remarks">
            <RemarksForm
              action={saveRemarksAction.bind(null, slug, term.id, cls.id, report.studentId)}
              values={report.remarks}
              canWriteHeadRemark={report.canPublish}
              registers={report.registers}
              suggest={
                remarkDrafting
                  ? {
                      ...remarkDrafting,
                      draft: draftRemarksAction.bind(null, slug, term.id, cls.id, report.studentId),
                      discard: discardDraftAction.bind(null, slug),
                    }
                  : null
              }
            />
          </Section>
        </div>
      )}
    </div>
  );
}

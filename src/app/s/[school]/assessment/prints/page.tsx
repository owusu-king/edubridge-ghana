import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FileDown, Printer } from "lucide-react";
import { AutoRefresh } from "@/components/ui/auto-refresh";
import { Badge, StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TGroupRow, TH, THead, TR } from "@/components/ui/table";
import { listReportCardBatches } from "@/server/assessment/batches";
import { db } from "@/server/db/client";
import { formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Print runs" };

const STATUS = {
  queued: { label: "Waiting", tone: "neutral" },
  running: { label: "Preparing", tone: "caution" },
  done: { label: "Ready", tone: "positive" },
  failed: { label: "Failed", tone: "critical" },
} as const;

function size(bytes: number): string {
  return bytes >= 1_000_000
    ? `${(bytes / 1_000_000).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export default async function PrintRunsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "assessment.enter")) notFound();
  const slug = ctx.tenant.slug;
  const batches = await listReportCardBatches(db(), ctx);
  const working = batches.some((b) => b.status === "queued" || b.status === "running");

  if (batches.length === 0) {
    return (
      <EmptyState
        icon={<Printer />}
        title="No print runs yet"
        description="Open a class and choose Print report cards. PDFs are kept for 7 days."
      />
    );
  }

  return (
    <div className="space-y-6">
      {working && <AutoRefresh everyMs={3000} />}
      <PageBar>
        <p className="text-sm text-ink-3">PDFs are kept for 7 days.</p>
      </PageBar>
      <TableFrame>
        <Table>
          <caption className="sr-only">Print runs, newest first</caption>
          <THead>
            <tr>
              <TH>Class</TH>
              <TH className="hidden sm:table-cell">Report cards</TH>
              <TH numeric className="hidden sm:table-cell">
                Size
              </TH>
              <TH>
                <span className="sr-only">Download</span>
              </TH>
            </tr>
          </THead>
          {batches.map((batch) => (
            <TBody key={batch.id} className="border-b border-line last:border-0">
              <TGroupRow>
                <TD colSpan={4}>
                  <span className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span>
                      <span className="font-medium text-ink">{batch.termName}</span>
                      <span className="ml-2 text-sm text-ink-3">
                        {formatDateTime(batch.createdAt, ctx.tenant.timezone)}
                        {batch.requestedBy ? ` · ${batch.requestedBy}` : ""}
                      </span>
                    </span>
                    {batch.status !== "done" && (
                      <StatusText tone={STATUS[batch.status].tone}>
                        {batch.status === "failed"
                          ? "Stopped after repeated errors. Print again from the class page."
                          : `${STATUS[batch.status].label}: ${batch.files.length} of ${batch.classCount} classes`}
                      </StatusText>
                    )}
                  </span>
                </TD>
              </TGroupRow>
              {batch.files.map((file) => (
                <TR key={file.id}>
                  <TD>
                    <span className="text-ink">{file.className}</span>
                    <span className="block text-sm text-ink-3 sm:hidden">{cards(file.reportCount)}</span>
                  </TD>
                  <TD className="hidden sm:table-cell">{cards(file.reportCount)}</TD>
                  <TD numeric className="hidden sm:table-cell">
                    {file.reportCount > 0 && size(file.byteSize)}
                  </TD>
                  <TD className="w-px text-right">
                    {file.reportCount > 0 ? (
                      <a
                        href={schoolPath(slug, `assessment/prints/${file.id}`)}
                        className={buttonStyles("secondary", "sm")}
                        aria-label={`Download ${file.className} report cards (PDF)`}
                      >
                        <FileDown aria-hidden="true" />
                        PDF
                      </a>
                    ) : (
                      <Badge>Skipped</Badge>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          ))}
        </Table>
      </TableFrame>
    </div>
  );
}

const cards = (count: number) =>
  count === 0 ? "None published" : `${count} ${count === 1 ? "report card" : "report cards"}`;

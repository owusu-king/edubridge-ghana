import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { PageHeader, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { cn } from "@/lib/cn";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listCases, listLeads, listMyReports, listReportableStudents } from "@/server/safeguarding/service";
import { formatDateTime, todayIn } from "@/lib/format";
import { CASE_STATUS_LABELS, CONCERN_CATEGORY_LABELS } from "@/lib/safeguarding";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { reportConcernAction } from "./actions";
import { ReportForm } from "./safeguarding-controls";

export const metadata: Metadata = { title: "Safeguarding" };

const TONE = { open: "critical", monitoring: "caution", closed: "neutral" } as const;

/** Reporting a concern (every member of staff), and the cases (the school's safeguarding leads only). */
export default async function SafeguardingPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "safeguarding.report")) notFound();
  const lead = allowed(ctx, "safeguarding.manage");
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  // Leads open on the cases; everyone else only reports.
  const view = lead && search.view !== "report" ? "cases" : "report";
  const [students, leads, mine, cases] = await Promise.all([
    view === "report" ? listReportableStudents(db(), ctx) : [],
    listLeads(db(), ctx),
    view === "report" ? listMyReports(db(), ctx) : [],
    view === "cases" ? listCases(db(), ctx) : null,
  ]);
  const base = schoolPath(slug, "safeguarding");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Safeguarding"
        description={
          leads.length
            ? `Seen only by ${leads.map((l) => l.name).join(" and ")}. If a child is in immediate danger, act first, then tell a lead at once.`
            : "No safeguarding lead is appointed yet: tell the Proprietor as well."
        }
      />

      {lead && (
        <Tabs
          label="Safeguarding"
          current={view}
          tabs={[
            { id: "cases", label: "Cases", href: base },
            { id: "report", label: "Report a concern", href: `${base}?view=report` },
          ]}
        />
      )}

      {cases && (
        <Section title="Cases" description="Every opening is recorded.">
          {cases.length === 0 ? (
            <p className="text-base text-ink-3">No cases.</p>
          ) : (
            <TableFrame>
              <Table>
                <caption className="sr-only">Safeguarding cases</caption>
                <THead>
                  <tr>
                    <TH>Case</TH>
                    <TH className="hidden sm:table-cell">Concern</TH>
                    <TH>Status</TH>
                    <TH className="hidden md:table-cell">Lead</TH>
                  </tr>
                </THead>
                <TBody>
                  {cases.map((c) => (
                    <TR key={c.id}>
                      <TD>
                        <Link
                          href={`${base}/${c.id}` as Route}
                          className="font-medium text-ink hover:underline"
                        >
                          {c.reference} · {c.student}
                        </Link>
                        <span className="block text-sm text-ink-3">
                          Reported {formatDateTime(c.reportedAt, tz)}
                        </span>
                      </TD>
                      <TD className="hidden sm:table-cell">{CONCERN_CATEGORY_LABELS[c.category]}</TD>
                      <TD>
                        <StatusText tone={TONE[c.status]}>{CASE_STATUS_LABELS[c.status]}</StatusText>
                        {c.openActions > 0 && (
                          <span className="block text-sm text-ink-3">
                            {c.openActions} {c.openActions === 1 ? "action" : "actions"} to do
                          </span>
                        )}
                      </TD>
                      <TD className="hidden md:table-cell">
                        {c.lead ?? <span className="text-ink-3">Not assigned</span>}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {view === "report" && (
        <div
          className={cn(
            "grid items-start gap-6",
            mine.length > 0 && "lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]",
          )}
        >
          <Section title="Report a concern">
            <ReportForm
              action={reportConcernAction.bind(null, slug)}
              students={students}
              today={todayIn(tz)}
            />
          </Section>
          {mine.length > 0 && (
            <Section title="Your reports" description="The leads follow up; details stay with them.">
              <ul className="divide-y divide-line border-y border-line">
                {mine.map((r) => (
                  <li key={r.reference} className="py-2.5 text-base text-ink">
                    {r.reference} · {r.student}
                    <span className="block text-sm text-ink-3">Sent {formatDateTime(r.reportedAt, tz)}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

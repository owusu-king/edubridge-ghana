import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { db } from "@/server/db/client";
import { listSupportPlans } from "@/server/early-warning/plans";
import { formatCalendarDate } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Early warning · Support plans" };

/** Support plans (R5-3, EWS-03) for the students the person looks after: open ones first, soonest review first. */
export default async function SupportPlansPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "early_warning.view")) notFound();
  const slug = ctx.tenant.slug;
  const plans = await listSupportPlans(db(), ctx);
  const open = plans.filter((p) => !p.closed);
  const closed = plans.filter((p) => p.closed);
  const view = search.view === "closed" ? "closed" : "open";
  const shown = view === "closed" ? closed : open;
  const base = schoolPath(slug, "early-warning/plans");
  return (
    <div className="space-y-6">
      <PageBar>
        <Views
          label="Support plans"
          views={[
            { id: "open", label: "Open", href: base, count: open.length },
            { id: "closed", label: "Closed", href: `${base}?view=closed`, count: closed.length },
          ]}
          current={view}
        />
      </PageBar>
      {shown.length === 0 ? (
        <EmptyState
          icon={<ClipboardList />}
          title={view === "closed" ? "No closed plans" : "No open plans"}
          description={
            view === "closed"
              ? "A closed plan keeps its history here."
              : "Open one from a review under Indicators."
          }
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Support plans</caption>
            <THead>
              <tr>
                <TH>Student</TH>
                <TH className="hidden sm:table-cell">Goal</TH>
                <TH className="hidden md:table-cell">Responsible</TH>
                <TH>{view === "closed" ? "Status" : "Review on"}</TH>
              </tr>
            </THead>
            <TBody>
              {shown.map((p) => (
                <TR key={p.id} className="relative">
                  <TD>
                    <Link
                      href={schoolPath(slug, `early-warning/plans/${p.id}`) as Route}
                      className="font-medium text-ink after:absolute after:inset-0 hover:underline"
                    >
                      {p.student.name}
                    </Link>
                    <span className="block text-sm text-ink-3">{p.student.className}</span>
                  </TD>
                  <TD className="hidden sm:table-cell">{p.goal}</TD>
                  <TD className="hidden text-ink-2 md:table-cell">{p.responsible}</TD>
                  <TD>
                    {p.closed ? (
                      <Badge>Closed</Badge>
                    ) : (
                      <span className="flex flex-wrap items-center gap-2 tabular-nums">
                        {formatCalendarDate(p.reviewOn)}
                        {p.overdue && <Badge tone="caution">Overdue</Badge>}
                      </span>
                    )}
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

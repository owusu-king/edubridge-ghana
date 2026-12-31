import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BedDouble } from "lucide-react";
import { ActionButton } from "@/components/ui/action-forms";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { listBoarders, listExeats } from "@/server/boarding/boarders";
import { db } from "@/server/db/client";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { requireTenant } from "@/web/auth";
import { signInAction, signOutAction } from "../actions";
import { ExeatDialog } from "../boarding-controls";
import { schoolPath } from "@/lib/routes";

export const metadata: Metadata = { title: "Boarding · Exeats" };

/** Boarders away on exeat now (overdue first), and the last 30 days (BRD-03). */
export default async function ExeatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "boarding.view")) notFound();
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  const exeat = allowed(ctx, "boarding.exeat");
  const [{ out, recent }, boarders] = await Promise.all([
    listExeats(db(), ctx),
    exeat ? listBoarders(db(), ctx) : Promise.resolve([]),
  ]);
  const overdue = out.filter((e) => e.overdueDays > 0).length;

  const view = search.view === "back" ? "back" : "out";
  const base = schoolPath(slug, "boarding/exeats");

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          exeat &&
          boarders.length > 0 && (
            <ExeatDialog
              action={signOutAction.bind(null, slug)}
              boarders={boarders.filter((b) => !out.some((e) => e.studentId === b.id))}
              today={todayIn(tz)}
            />
          )
        }
      >
        <Views
          label="Exeats shown"
          current={view}
          views={[
            { id: "out", label: "Out now", href: base, count: out.length },
            { id: "back", label: "Back in 30 days", href: `${base}?view=back` },
          ]}
        />
        {view === "out" && overdue > 0 && <StatusText tone="critical">{overdue} overdue</StatusText>}
      </PageBar>

      {view === "out" &&
        (out.length === 0 ? (
          <EmptyState
            icon={<BedDouble />}
            title="Every boarder is in"
            description="Boarders signed out on exeat appear here until they are back."
          />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Boarders out on exeat</caption>
              <THead>
                <tr>
                  <TH>Boarder</TH>
                  <TH className="hidden md:table-cell">Why</TH>
                  <TH>Due back</TH>
                  {exeat && (
                    <TH>
                      <span className="sr-only">Sign in</span>
                    </TH>
                  )}
                </tr>
              </THead>
              <TBody>
                {out.map((e) => (
                  <TR key={e.id}>
                    <TD>
                      <span className="font-medium text-ink">{e.student}</span>
                      <span className="block text-sm text-ink-3">
                        {e.house} · out {formatDateTime(e.outAt, tz)}
                      </span>
                    </TD>
                    <TD className="hidden md:table-cell">
                      {e.reason}
                      <span className="block text-sm text-ink-3">With {e.collectedBy}</span>
                    </TD>
                    <TD>
                      {e.overdueDays > 0 ? (
                        <StatusText tone="critical">
                          {e.overdueDays} {e.overdueDays === 1 ? "day" : "days"} late
                        </StatusText>
                      ) : (
                        formatCalendarDate(e.expectedBackOn)
                      )}
                    </TD>
                    {exeat && (
                      <TD className="w-px py-1.5 text-right">
                        <ActionButton
                          action={signInAction.bind(null, slug, e.id)}
                          label="Back in"
                          ariaLabel={`Sign ${e.student} back in`}
                        />
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        ))}

      {view === "back" &&
        (recent.length === 0 ? (
          <EmptyState
            icon={<BedDouble />}
            title="Nobody back yet"
            description="Exeats that ended in the last 30 days appear here."
          />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Boarders back from exeat</caption>
              <THead>
                <tr>
                  <TH>Boarder</TH>
                  <TH className="hidden sm:table-cell">Out</TH>
                  <TH>Back</TH>
                  <TH className="hidden md:table-cell">Why</TH>
                </tr>
              </THead>
              <TBody>
                {recent.map((e) => (
                  <TR key={e.id}>
                    <TD>
                      <span className="font-medium text-ink">{e.student}</span>
                      <span className="block text-sm text-ink-3">{e.house}</span>
                    </TD>
                    <TD className="hidden sm:table-cell">{formatDateTime(e.outAt, tz)}</TD>
                    <TD>{formatDateTime(e.backAt!, tz)}</TD>
                    <TD className="hidden md:table-cell">{e.reason}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        ))}
    </div>
  );
}

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Tabs } from "@/components/ui/tabs";
import { LeaveBalances } from "@/components/staff/leave-balances";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getLeaveOverview, getMyLeave, type LeaveRow } from "@/server/staff/leave";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { LEAVE_STATUS_LABELS } from "@/lib/staff";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { cancelLeaveAction, decideLeaveAction, requestLeaveAction } from "./actions";
import { AskLeaveDialog, DecideLeaveDialogs } from "./leave-controls";

export const metadata: Metadata = { title: "Leave" };

const TONE = { pending: "caution", approved: "positive", declined: "neutral", cancelled: "neutral" } as const;
const dates = (l: { startsOn: string; endsOn: string }) =>
  l.startsOn === l.endsOn
    ? formatCalendarDate(l.startsOn)
    : `${formatCalendarDate(l.startsOn)} to ${formatCalendarDate(l.endsOn)}`;

/** Leave (HR-03): one's own leave and balances, and for approvers the requests waiting and who is away. */
export default async function LeavePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "leave.request")) notFound();
  const approver = allowed(ctx, "leave.approve");
  const [mine, overview] = await Promise.all([
    getMyLeave(db(), ctx),
    approver ? getLeaveOverview(db(), ctx) : null,
  ]);
  const slug = ctx.tenant.slug;
  const base = schoolPath(slug, "leave");
  // Approvers open on everyone's leave; their own is beside it.
  const view = approver && search.view !== "yours" ? "staff" : "yours";
  const tz = ctx.tenant.timezone;
  const today = todayIn(tz);
  const types = mine.types.filter((t) => !t.archived).map((t) => ({ value: t.id, label: t.name }));
  const staffLink = (l: LeaveRow) =>
    allowed(ctx, "staff.view") ? (
      <Link
        href={`${schoolPath(slug, "staff")}/${l.staffId}` as Route}
        className="font-medium text-ink hover:underline"
      >
        {l.staffName}
      </Link>
    ) : (
      <span className="font-medium text-ink">{l.staffName}</span>
    );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Leave"
        actions={
          mine.staff &&
          types.length > 0 && (
            <AskLeaveDialog action={requestLeaveAction.bind(null, slug)} types={types} today={today} />
          )
        }
      />

      {approver && (
        <Tabs
          label="Leave"
          current={view}
          tabs={[
            { id: "staff", label: "Staff", href: base, count: overview?.waiting.length || undefined },
            { id: "yours", label: "Yours", href: `${base}?view=yours` },
          ]}
        />
      )}

      {view === "staff" && overview && (
        <>
          <Section title="Waiting for a decision" description="You cannot decide your own leave.">
            {overview.waiting.length === 0 ? (
              <p className="text-base text-ink-3">Nothing waiting.</p>
            ) : (
              <ul className="divide-y divide-line border-y border-line">
                {overview.waiting.map((l) => (
                  <li
                    key={l.id}
                    className="flex flex-col gap-3 py-4 sm:flex-row sm:items-start sm:justify-between"
                  >
                    <div className="min-w-0 space-y-0.5">
                      {staffLink(l)}
                      <p className="text-base text-ink-2">
                        {l.type}, {dates(l)} · {l.days} {l.days === 1 ? "day" : "days"}
                        {l.overBalance ? (
                          <span className="text-critical"> · {l.overBalance} over allowance</span>
                        ) : null}
                      </p>
                      {l.reason && <p className="text-sm text-ink-2">“{l.reason}”</p>}
                      <p className="text-sm text-ink-3">Asked {formatDateTime(l.createdAt, tz)}</p>
                    </div>
                    <DecideLeaveDialogs
                      approve={decideLeaveAction.bind(null, slug, l.id, true)}
                      decline={decideLeaveAction.bind(null, slug, l.id, false)}
                      name={l.staffName}
                      overBalance={l.overBalance}
                    />
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <div className="grid gap-6 lg:grid-cols-2">
            <Section title="Away today">
              {overview.awayToday.length === 0 ? (
                <p className="text-base text-ink-3">No one today.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {overview.awayToday.map((l) => (
                    <li key={l.id} className="py-2.5">
                      {staffLink(l)}
                      <span className="block text-sm text-ink-3">
                        {l.type}, back after {formatCalendarDate(l.endsOn)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section title="Next 30 days">
              {overview.upcoming.length === 0 ? (
                <p className="text-base text-ink-3">None coming up.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {overview.upcoming.map((l) => (
                    <li key={l.id} className="flex items-start justify-between gap-3 py-2.5">
                      <span>
                        {staffLink(l)}
                        <span className="block text-sm text-ink-3">
                          {l.type}, {dates(l)}
                        </span>
                      </span>
                      <RowActionMenu
                        label={`More actions for ${l.staffName}`}
                        items={[
                          {
                            label: "Cancel leave",
                            danger: true,
                            action: cancelLeaveAction.bind(null, slug, l.id),
                          },
                        ]}
                      />
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </>
      )}

      {view === "yours" &&
        (!mine.staff ? (
          <EmptyState title="You have no staff record" description="Ask the office to add and link one." />
        ) : types.length === 0 ? (
          <EmptyState title="No leave types yet" description="The office sets them up under Staff." />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Section
              title={`Your leave in ${mine.year}`}
              help="Counted Monday to Friday, without school holidays."
            >
              <LeaveBalances balances={mine.balances} />
            </Section>
            <Section title="Your requests">
              {mine.requests.length === 0 && <p className="text-base text-ink-3">None this year.</p>}
              {mine.requests.length > 0 && (
                <TableFrame>
                  <Table>
                    <caption className="sr-only">Your leave requests</caption>
                    <THead>
                      <tr>
                        <TH>Leave</TH>
                        <TH>Dates</TH>
                        <TH numeric>Days</TH>
                        <TH>Status</TH>
                        <TH>
                          <span className="sr-only">Actions</span>
                        </TH>
                      </tr>
                    </THead>
                    <TBody>
                      {mine.requests.map((l) => (
                        <TR key={l.id}>
                          <TD>{l.type}</TD>
                          <TD>{dates(l)}</TD>
                          <TD numeric>{l.days}</TD>
                          <TD>
                            <StatusText tone={TONE[l.status]}>{LEAVE_STATUS_LABELS[l.status]}</StatusText>
                            {l.decisionNote && (
                              <span className="block text-sm text-ink-3">{l.decisionNote}</span>
                            )}
                          </TD>
                          <TD className="text-right">
                            {(l.status === "pending" || (l.status === "approved" && l.startsOn > today)) && (
                              <RowActionMenu
                                label={`More actions for ${l.type}, ${dates(l)}`}
                                items={[
                                  {
                                    label: "Cancel",
                                    danger: true,
                                    action: cancelLeaveAction.bind(null, slug, l.id),
                                  },
                                ]}
                              />
                            )}
                          </TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableFrame>
              )}
            </Section>
          </div>
        ))}
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { UploadForm } from "@/components/ui/action-forms";
import { buttonStyles } from "@/components/ui/button";
import { DescriptionList, EmptyState, PageBar, PageHeader, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { LeaveBalances } from "@/components/staff/leave-balances";
import { allowed } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { DomainError } from "@/server/errors";
import { getStaffLeave, listLeaveTypes } from "@/server/staff/leave";
import { getStaff, listLinkableMembers, listStaffLists } from "@/server/staff/records";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { EMPLOYMENT_EVENT_LABELS, EMPLOYMENT_TYPE_LABELS, LEAVE_STATUS_LABELS } from "@/lib/staff";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  changeEmploymentAction,
  linkStaffMemberAction,
  recordLeaveAction,
  removeStaffDocumentAction,
  updateStaffDetailsAction,
  uploadStaffDocumentAction,
} from "../actions";
import { EditDetailsDialog, EmploymentDialog, LinkMemberDialog, RecordLeaveDialog } from "../staff-controls";

export const metadata: Metadata = { title: "Staff member" };

const LEAVE_TONE = {
  pending: "caution",
  approved: "positive",
  declined: "neutral",
  cancelled: "neutral",
} as const;

export default async function StaffMemberPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school, id }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Pages render alongside the layout, so each checks access itself too.
  if (!allowed(ctx, "staff.view")) notFound();
  let detail;
  try {
    detail = await getStaff(db(), ctx, id);
  } catch (error) {
    if (error instanceof DomainError) notFound();
    throw error;
  }
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  const today = todayIn(tz);
  const canManage = allowed(ctx, "staff.manage");
  const canDocs = allowed(ctx, "staff.documents");
  const canRecordLeave = allowed(ctx, "leave.approve");
  const base = `${schoolPath(slug, "staff")}/${id}`;
  const views = [
    { id: "overview", label: "Overview", href: base },
    { id: "leave", label: "Leave", href: `${base}?view=leave` },
    ...(canDocs ? [{ id: "documents", label: "Documents", href: `${base}?view=documents` }] : []),
    { id: "history", label: "History", href: `${base}?view=history` },
  ];
  const view = views.find((v) => v.id === search.view)?.id ?? "overview";
  const [leave, types, lists, campuses, members] = await Promise.all([
    view === "leave" ? getStaffLeave(db(), ctx, id) : null,
    view === "leave" ? listLeaveTypes(db(), ctx) : [],
    canManage ? listStaffLists(db(), ctx) : null,
    canManage ? listCampuses(db(), ctx) : null,
    canManage ? listLinkableMembers(db(), ctx) : null,
  ]);
  const r = detail.record;
  const options = {
    departments: (lists?.departments ?? [])
      .filter((d) => !d.archived)
      .map((d) => ({ value: d.id, label: d.name })),
    positions: (lists?.positions ?? [])
      .filter((p) => !p.archived)
      .map((p) => ({ value: p.id, label: p.name })),
    campuses: (campuses ?? [])
      .filter((c) => c.status === "active" && (ctx.campusIds === null || ctx.campusIds.includes(c.id)))
      .map((c) => ({ value: c.id, label: c.name })),
  };
  const employment = {
    employmentType: r.employmentType,
    departmentId: r.departmentId,
    positionId: r.positionId,
    campusId: r.campusId,
  };
  const memberOptions = [
    ...(detail.account && r.membershipId ? [{ value: r.membershipId, label: detail.account.name }] : []),
    ...(members ?? []).map((m) => ({ value: m.id, label: `${m.name} (${m.email})` })),
  ];
  const activeTypes = types.filter((t) => !t.archived).map((t) => ({ value: t.id, label: t.name }));
  const notGiven = <span className="text-ink-3">Not given</span>;
  const notSet = <span className="text-ink-3">Not set</span>;

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "staff"), label: "Staff" }}
        title={detail.name}
        status={
          r.status === "active" ? (
            <StatusText tone="positive">Working here</StatusText>
          ) : (
            <StatusText tone="neutral">Left on {formatCalendarDate(r.leftOn!)}</StatusText>
          )
        }
        description={`${r.staffNumber}${detail.position ? ` · ${detail.position}` : ""}`}
        actions={
          canManage && (
            <>
              <EditDetailsDialog action={updateStaffDetailsAction.bind(null, slug, id)} values={r} />
              <RowActionMenu
                label={`More actions for ${detail.name}`}
                size="md"
                items={[
                  r.status === "active" && {
                    label: "Change employment",
                    dialog: (
                      <EmploymentDialog
                        action={changeEmploymentAction.bind(null, slug, id, "changed")}
                        kind="changed"
                        options={options}
                        values={employment}
                        today={today}
                      />
                    ),
                  },
                  {
                    label: r.membershipId ? "Change account" : "Link an account",
                    dialog: (
                      <LinkMemberDialog
                        action={linkStaffMemberAction.bind(null, slug, id)}
                        members={memberOptions}
                        current={r.membershipId}
                      />
                    ),
                  },
                  r.status === "active"
                    ? {
                        label: "Record leaving",
                        danger: true,
                        dialog: (
                          <EmploymentDialog
                            action={changeEmploymentAction.bind(null, slug, id, "left")}
                            kind="left"
                            options={options}
                            values={employment}
                            today={today}
                          />
                        ),
                      }
                    : {
                        label: "Record return",
                        dialog: (
                          <EmploymentDialog
                            action={changeEmploymentAction.bind(null, slug, id, "returned")}
                            kind="returned"
                            options={options}
                            values={employment}
                            today={today}
                          />
                        ),
                      },
                ]}
              />
            </>
          )
        }
      />

      <PageBar
        actions={
          view === "leave" &&
          canRecordLeave &&
          r.status === "active" &&
          activeTypes.length > 0 && (
            <RecordLeaveDialog
              action={recordLeaveAction.bind(null, slug, id)}
              types={activeTypes}
              today={today}
            />
          )
        }
      >
        <Views label="Staff member" views={views} current={view} />
      </PageBar>

      {view === "overview" && (
        <div className="grid gap-6 lg:grid-cols-2">
          <Section title="Personal details">
            <DescriptionList
              items={[
                {
                  term: "Sex",
                  detail: r.sex === "female" ? "Female" : r.sex === "male" ? "Male" : notGiven,
                },
                {
                  term: "Date of birth",
                  detail: r.dateOfBirth ? formatCalendarDate(r.dateOfBirth) : notGiven,
                },
                { term: "Phone", detail: r.phone ? formatPhone(r.phone) : notGiven },
                { term: "Email", detail: r.email ?? notGiven },
                { term: "Address", detail: r.address ?? notGiven },
                { term: "Qualifications", detail: r.qualifications ?? notGiven },
                {
                  term: "Emergency contact",
                  detail: r.emergencyName
                    ? [
                        r.emergencyName,
                        r.emergencyRelationship,
                        r.emergencyPhone ? formatPhone(r.emergencyPhone) : null,
                      ]
                        .filter(Boolean)
                        .join(", ")
                    : notGiven,
                },
              ]}
            />
          </Section>
          <Section title="Employment">
            <DescriptionList
              items={[
                { term: "Employment", detail: EMPLOYMENT_TYPE_LABELS[r.employmentType] },
                { term: "Position", detail: detail.position ?? notSet },
                { term: "Department", detail: detail.department ?? notSet },
                ...(detail.campus ? [{ term: "Campus", detail: detail.campus }] : []),
                { term: "Started", detail: formatCalendarDate(r.startedOn) },
                ...(r.leavingReason ? [{ term: "Why they left", detail: r.leavingReason }] : []),
                {
                  term: "EduBridge account",
                  detail: detail.account ? `${detail.account.name} (${detail.account.email})` : "None",
                },
                ...(detail.teaching.classTeacherOf.length
                  ? [{ term: "Class teacher of", detail: detail.teaching.classTeacherOf.join(", ") }]
                  : []),
                ...(detail.teaching.subjects.length
                  ? [
                      {
                        term: "Teaches",
                        detail: detail.teaching.subjects
                          .map((t) => `${t.subject} (${t.className})`)
                          .join(", "),
                      },
                    ]
                  : []),
              ]}
            />
          </Section>
        </div>
      )}

      {view === "leave" &&
        leave &&
        (leave.balances.length === 0 ? (
          <EmptyState
            title="No leave types yet"
            description="Leave is counted against the school's own leave types."
            action={
              canManage && (
                <Link href={schoolPath(slug, "staff/settings")} className={buttonStyles("primary")}>
                  Set them up
                </Link>
              )
            }
          />
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
            <Section
              title={`Leave in ${leave.year}`}
              help="Counted Monday to Friday, without school holidays."
            >
              <LeaveBalances balances={leave.balances} />
            </Section>
            <Section title="Requests">
              {leave.requests.length === 0 && <p className="text-base text-ink-3">None this year.</p>}
              {leave.requests.length > 0 && (
                <TableFrame>
                  <Table>
                    <caption className="sr-only">Leave of {detail.name}</caption>
                    <THead>
                      <tr>
                        <TH>Leave</TH>
                        <TH>Dates</TH>
                        <TH numeric>Days</TH>
                        <TH>Status</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {leave.requests.map((l) => (
                        <TR key={l.id}>
                          <TD className="text-ink">
                            {l.type}
                            {l.reason && <span className="block text-sm text-ink-3">{l.reason}</span>}
                          </TD>
                          <TD>
                            {formatCalendarDate(l.startsOn)}
                            {l.endsOn !== l.startsOn ? ` to ${formatCalendarDate(l.endsOn)}` : ""}
                          </TD>
                          <TD numeric>{l.days}</TD>
                          <TD>
                            <StatusText tone={LEAVE_TONE[l.status]}>
                              {LEAVE_STATUS_LABELS[l.status]}
                            </StatusText>
                            {l.decisionNote && (
                              <span className="block text-sm text-ink-3">{l.decisionNote}</span>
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

      {view === "documents" && detail.documents && (
        <Section title="Documents" description="Private. Downloads are recorded.">
          {detail.documents.length === 0 ? (
            <p className="text-base text-ink-3">No documents yet.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line">
              {detail.documents.map((d) => (
                <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <a
                      href={`${base}/documents/${d.id}`}
                      className="font-medium text-accent hover:underline"
                      aria-label={`Download ${d.filename}`}
                    >
                      {d.filename}
                    </a>
                    <p className="text-sm text-ink-3">
                      Added by {d.uploadedBy}, {formatDateTime(d.uploadedAt, tz)}
                    </p>
                  </div>
                  {canManage && (
                    <RowActionMenu
                      label={`More actions for ${d.filename}`}
                      items={[
                        {
                          label: "Remove",
                          danger: true,
                          action: removeStaffDocumentAction.bind(null, slug, id, d.id),
                        },
                      ]}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <UploadForm
              action={uploadStaffDocumentAction.bind(null, slug, id)}
              label="Add a document"
              accept="application/pdf,image/png,image/jpeg"
              submitLabel="Upload"
            />
          )}
        </Section>
      )}

      {view === "history" && (
        <Section title="Employment history" description="Never edited.">
          <ol className="divide-y divide-line border-y border-line">
            {detail.history.map((h, i) => (
              <li key={i} className="py-3">
                <p className="text-base text-ink">
                  {EMPLOYMENT_EVENT_LABELS[h.kind]} on {formatCalendarDate(h.effectiveOn)}
                  {h.kind !== "left" && (
                    <span className="text-ink-2">
                      {" "}
                      · {EMPLOYMENT_TYPE_LABELS[h.employmentType]}
                      {h.position ? `, ${h.position}` : ""}
                      {h.department ? `, ${h.department}` : ""}
                      {h.campus ? `, ${h.campus}` : ""}
                    </span>
                  )}
                </p>
                {h.note && <p className="text-sm text-ink-2">{h.note}</p>}
                <p className="text-sm text-ink-3">
                  Recorded by {h.recordedBy}, {formatDateTime(h.recordedAt, tz)}
                </p>
              </li>
            ))}
          </ol>
        </Section>
      )}
    </div>
  );
}

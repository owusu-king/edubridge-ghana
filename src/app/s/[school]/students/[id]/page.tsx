import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { Avatar, Facts, PageHeader, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { formatCalendarDate, initials, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { studentTabs } from "@/lib/student-tabs";
import type { StudentStatus } from "@/lib/students";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getStudentAccount } from "@/server/fees/ledger";
import { listGuardians } from "@/server/students/guardians";
import { getStudent, listClassOptions } from "@/server/students/service";
import { requireTenant } from "@/web/auth";
import { assignClassAction, setStudentStatusAction, updateStudentAction } from "../actions";
import { EditStudentDialog } from "../student-forms";
import { recordPaymentAction } from "./account-actions";
import { RecordPaymentDialog } from "./account-controls";
import { balanceText } from "./fee-account";
import { FeesTab } from "./fees-tab";
import { GuardianList } from "./guardian-list";
import { MessagesTab } from "./messages-tab";
import { RecordsTab } from "./records-tab";
import { StudentActions } from "./student-actions";

export const metadata: Metadata = { title: "Student" };

const STATUS: Record<StudentStatus, React.ReactNode> = {
  active: <StatusText tone="positive">Active</StatusText>,
  suspended: <StatusText tone="caution">Suspended</StatusText>,
  withdrawn: <StatusText tone="neutral">Withdrawn</StatusText>,
  transferred: <StatusText tone="neutral">Transferred</StatusText>,
  graduated: <StatusText tone="neutral">Graduated</StatusText>,
};

/**
 * One student (2026-12-28): who they are and what can be done at the top, then one part at a time. The overview answers most
 * visits (class, guardians, balance); each other tab loads only its own records, and only for people who may see them.
 */
export default async function StudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; id: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school, id }, { view }] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "students.view")) notFound();
  const slug = ctx.tenant.slug;
  const base = schoolPath(slug, `students/${id}`);
  const canManage = allowed(ctx, "students.manage");
  const canSeeFees = allowed(ctx, "fees.view");
  const tabs = studentTabs(ctx).map((t) => ({
    ...t,
    href: t.id === "overview" ? base : `${base}?view=${t.id}`,
  }));
  const current = tabs.find((t) => t.id === view)?.id ?? "overview";

  const [student, guardianLinks, classes, account] = await Promise.all([
    getStudent(db(), ctx, id),
    listGuardians(db(), ctx, id),
    canManage ? listClassOptions(db(), ctx) : [],
    canSeeFees && current === "overview" ? getStudentAccount(db(), ctx, id) : null,
  ]);
  if (!student) notFound();
  const guardians = guardianLinks ?? [];
  const notRecorded = <span className="text-ink-3">Not recorded</span>;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href={schoolPath(slug, "students")}
          className="inline-flex items-center gap-1.5 text-sm text-ink-3 hover:text-ink"
        >
          <ArrowLeft aria-hidden="true" className="size-3.5" />
          Students
        </Link>
        <PageHeader
          title={student.fullName}
          media={
            <Avatar
              size="lg"
              initials={initials(student.fullName)}
              photo={student.photo ? `${base}/photo` : undefined}
            />
          }
          description={
            <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="font-mono">{student.admissionNumber}</span>
              {student.currentClass && <span className="text-ink-2">{student.currentClass.name}</span>}
              {STATUS[student.status]}
              {student.preferredName && <span>Known as {student.preferredName}</span>}
              {student.statusReason && student.status !== "active" && <span>{student.statusReason}</span>}
            </span>
          }
          actions={
            <>
              {canManage && (
                <>
                  <EditStudentDialog
                    action={updateStudentAction.bind(null, slug, student.id)}
                    defaults={student}
                  />
                  <StudentActions
                    name={student.fullName}
                    status={student.status}
                    changeStatus={setStudentStatusAction.bind(null, slug, student.id)}
                    changeClass={
                      student.status === "active" && classes.length > 0
                        ? {
                            action: assignClassAction.bind(null, slug, student.id),
                            classes: classes.map((c) => ({ id: c.id, name: c.name })),
                            currentClassId: student.currentClass?.id,
                          }
                        : undefined
                    }
                  />
                </>
              )}
              {canSeeFees && allowed(ctx, "payments.record") && (
                <RecordPaymentDialog
                  currency={ctx.tenant.currencyCode}
                  action={recordPaymentAction.bind(null, slug, student.id)}
                  studentName={student.fullName}
                  payerName={guardians.find((g) => g.isPrimary)?.fullName}
                  today={todayIn(ctx.tenant.timezone)}
                />
              )}
            </>
          }
        />
      </div>
      <Tabs label="Student" tabs={tabs} current={current} />

      {current === "fees" ? (
        <FeesTab ctx={ctx} student={student} guardians={guardians} />
      ) : current === "messages" ? (
        <MessagesTab ctx={ctx} studentId={student.id} />
      ) : current === "records" ? (
        <RecordsTab ctx={ctx} student={student} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Section title="Details" className="lg:order-last">
            <Facts
              items={[
                {
                  term: "Class",
                  detail: student.currentClass?.name ?? (
                    <span className="text-ink-3">No class this term</span>
                  ),
                },
                ...(account
                  ? [
                      {
                        term: "Fees",
                        detail: (
                          <Link
                            href={`${base}?view=fees` as Route}
                            scroll={false}
                            className="font-medium text-accent tabular-nums hover:underline"
                          >
                            {balanceText(account.balancePesewas, ctx.tenant.currencyCode)}
                          </Link>
                        ),
                      },
                    ]
                  : []),
                { term: "Sex", detail: student.sex === "female" ? "Female" : "Male" },
                {
                  term: "Date of birth",
                  detail: student.dateOfBirth ? formatCalendarDate(student.dateOfBirth) : notRecorded,
                },
                {
                  term: "Admitted",
                  detail: student.admittedOn ? formatCalendarDate(student.admittedOn) : notRecorded,
                },
              ]}
            />
          </Section>
          <div className="min-w-0 space-y-6">
            <GuardianList ctx={ctx} studentId={student.id} guardians={guardians} />
            {student.history.length > 0 && (
              <Section title="Classes">
                <TableFrame>
                  <Table>
                    <caption className="sr-only">Class history</caption>
                    <THead>
                      <tr>
                        <TH>Term</TH>
                        <TH>Class</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {student.history.map((h) => (
                        <TR key={`${h.yearName}-${h.termName}`}>
                          <TD>
                            {h.termName}, {h.yearName}
                          </TD>
                          <TD className="text-ink">{h.className}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableFrame>
              </Section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

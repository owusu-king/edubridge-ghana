import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { DemoRegisterScreen } from "@/components/attendance/demo-register";
import { RegisterScreen } from "@/components/attendance/register-screen";
import { buttonStyles } from "@/components/ui/button";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PageHeader, Section } from "@/components/ui/layout";
import { getClassAttendance, getRegister } from "@/server/attendance/registers";
import { db } from "@/server/db/client";
import { attendanceRate, isIsoDate, nearestWeekday } from "@/lib/attendance";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { syncRegisterAction } from "../actions";

export const metadata: Metadata = { title: "Register" };

const weekday = new Intl.DateTimeFormat("en-GH", { weekday: "long", timeZone: "UTC" });

export default async function RegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ school, classId }, search] = await Promise.all([params, searchParams]);
  const { ctx, user } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "attendance.take")) notFound();
  const slug = ctx.tenant.slug;
  const today = todayIn(ctx.tenant.timezone);
  const date = isIsoDate(search.date) && search.date <= today ? search.date : today;
  const [register, summary] = await Promise.all([
    getRegister(db(), ctx, classId, date),
    getClassAttendance(db(), ctx, classId, date),
  ]);
  if (!register) notFound();
  const base = schoolPath(slug, "attendance");
  const previous = nearestWeekday(date, -1);
  const next = nearestWeekday(date, 1);

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: `${base}?date=${date}`, label: "All classes", reload: true }}
        title={register.cls.name}
        description={[
          `${weekday.format(new Date(`${date}T00:00:00Z`))} ${formatCalendarDate(date)}${date === today ? " (today)" : ""}`,
          register.term?.name,
          register.takenBy && `Taken by ${register.takenBy}`,
        ]
          .filter(Boolean)
          .join(" · ")}
        actions={
          <>
            <a href={`${base}/${register.cls.id}?date=${previous}`} className={buttonStyles("secondary")}>
              <ChevronLeft aria-hidden="true" />
              Previous day
            </a>
            {next <= today && (
              <a href={`${base}/${register.cls.id}?date=${next}`} className={buttonStyles("secondary")}>
                Next day
                <ChevronRight aria-hidden="true" />
              </a>
            )}
          </>
        }
      />

      {register.students.length === 0 ? (
        <p className="text-base text-ink-3">{register.term ? "No students this term." : "Not a term day."}</p>
      ) : ctx.demoVisitor ? (
        <DemoRegisterScreen
          classId={register.cls.id}
          date={date}
          lock={register.lock}
          students={register.students}
        />
      ) : (
        <RegisterScreen
          slug={slug}
          userId={user.id}
          classId={register.cls.id}
          className={register.cls.name}
          date={date}
          lock={register.lock}
          students={register.students}
          send={syncRegisterAction.bind(null, slug)}
          timeZone={ctx.tenant.timezone}
        />
      )}

      {summary && summary.registers > 0 && (
        <Section
          level={3}
          title={`${register.term?.name} so far`}
          description={`${summary.registers} ${summary.registers === 1 ? "register" : "registers"} taken`}
          help="These totals go on report cards unless the class teacher enters others."
        >
          <TableFrame>
            <Table>
              <caption className="sr-only">Attendance this term</caption>
              <THead>
                <tr>
                  <TH>Student</TH>
                  <TH numeric>Attended</TH>
                  <TH numeric className="hidden sm:table-cell">
                    Late
                  </TH>
                  <TH numeric className="hidden sm:table-cell">
                    Absent
                  </TH>
                  <TH numeric className="hidden sm:table-cell">
                    Excused
                  </TH>
                </tr>
              </THead>
              <TBody>
                {summary.students.map((s) => (
                  <TR key={s.id}>
                    <TD className="font-medium text-ink">{s.name}</TD>
                    <TD numeric>
                      {s.totals.present + s.totals.late} of {s.totals.open}
                      {s.totals.open > 0 && (
                        <span className="text-sm text-ink-3"> ({attendanceRate(s.totals)}%)</span>
                      )}
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {s.totals.late}
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {s.totals.absent}
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {s.totals.excused}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        </Section>
      )}
    </div>
  );
}

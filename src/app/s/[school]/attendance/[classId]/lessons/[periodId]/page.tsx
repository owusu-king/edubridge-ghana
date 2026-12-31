import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegisterScreen } from "@/components/attendance/register-screen";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { PageHeader, Section } from "@/components/ui/layout";
import { getLessonRegister } from "@/server/attendance/lessons";
import { db } from "@/server/db/client";
import { isIsoDate } from "@/lib/attendance";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { syncRegisterAction } from "../../../actions";

export const metadata: Metadata = { title: "Lesson register" };

const weekday = new Intl.DateTimeFormat("en-GH", { weekday: "long", timeZone: "UTC" });

/** Who was in one timetabled lesson on one day. Works offline like the class register. */
export default async function LessonRegisterPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; classId: string; periodId: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ school, classId, periodId }, search] = await Promise.all([params, searchParams]);
  const { ctx, user } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "attendance.take")) notFound();
  const slug = ctx.tenant.slug;
  const today = todayIn(ctx.tenant.timezone);
  const date = isIsoDate(search.date) && search.date <= today ? search.date : today;
  const register = await getLessonRegister(db(), ctx, classId, date, periodId);
  if (!register) notFound();
  const { lesson } = register;
  const back = `${schoolPath(slug, "attendance")}?date=${date}`;
  const summary = register.termSummary;

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: back, label: "All registers", reload: true }}
        title={`${lesson.subjectName}, ${lesson.className}`}
        description={[
          `${weekday.format(new Date(`${date}T00:00:00Z`))} ${formatCalendarDate(date)}${date === today ? " (today)" : ""}`,
          `${lesson.periodName}, ${lesson.startsAt}–${lesson.endsAt}`,
          lesson.teacherName,
          register.takenBy && `Taken by ${register.takenBy}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      />

      {register.students.length === 0 ? (
        <p className="text-base text-ink-3">{register.term ? "No students this term." : "Not a term day."}</p>
      ) : (
        <RegisterScreen
          slug={slug}
          userId={user.id}
          classId={lesson.classId}
          className={`${lesson.className}, ${lesson.subjectName} (${lesson.periodName})`}
          date={date}
          periodId={lesson.periodId}
          lock={register.lock}
          students={register.students}
          send={syncRegisterAction.bind(null, slug)}
          timeZone={ctx.tenant.timezone}
        />
      )}

      {summary && summary.held > 0 && (
        <Section
          level={3}
          title={`${lesson.subjectName} this term`}
          description={`${summary.held} ${summary.held === 1 ? "register" : "registers"} taken`}
        >
          <TableFrame>
            <Table>
              <caption className="sr-only">
                {lesson.subjectName} attendance this term, {lesson.className}
              </caption>
              <THead>
                <tr>
                  <TH>Student</TH>
                  <TH numeric>Lessons attended</TH>
                </tr>
              </THead>
              <TBody>
                {register.students.map((s) => {
                  const attended = summary.attended.get(s.id) ?? 0;
                  return (
                    <TR key={s.id}>
                      <TD className="font-medium text-ink">{s.name}</TD>
                      <TD numeric>
                        {attended} of {summary.held}
                        <span className="text-sm text-ink-3">
                          {" "}
                          ({Math.round((attended * 100) / summary.held)}%)
                        </span>
                      </TD>
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        </Section>
      )}
    </div>
  );
}

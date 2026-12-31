import type { Metadata } from "next";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarCheck } from "lucide-react";
import { OfflineStatus } from "@/components/attendance/offline-status";
import { StatusText } from "@/components/ui/badge";
import { Alert } from "@/components/ui/alert";
import { FilterDate, FilterForm } from "@/components/ui/filters";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { listLessonRegisters, type LessonSummary, type MissedLesson } from "@/server/attendance/lessons";
import { listRegisters } from "@/server/attendance/registers";
import { db } from "@/server/db/client";
import { isIsoDate } from "@/lib/attendance";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { syncRegisterAction } from "./actions";

export const metadata: Metadata = { title: "Attendance" };

const weekday = new Intl.DateTimeFormat("en-GH", { weekday: "long", timeZone: "UTC" });

export default async function AttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx, user } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "attendance.take")) notFound();
  const slug = ctx.tenant.slug;
  const today = todayIn(ctx.tenant.timezone);
  const date = isIsoDate(search.date) && search.date <= today ? search.date : today;
  const [{ term, classes, lock }, lessonDay] = await Promise.all([
    listRegisters(db(), ctx, date),
    listLessonRegisters(db(), ctx, date),
  ]);
  const base = schoolPath(slug, "attendance");
  const registerUrl = (classId: string) => `${base}/${classId}?date=${date}`;
  const lessonUrl = (classId: string, periodId: string) =>
    `${base}/${classId}/lessons/${periodId}?date=${date}`;
  const lessons = lessonDay.lessons;
  const taken = classes.filter((c) => c.register && c.register.marked >= c.students).length;

  return (
    <div className="space-y-6">
      <OfflineStatus
        slug={slug}
        userId={user.id}
        send={syncRegisterAction.bind(null, slug)}
        savePages={
          date === today
            ? [
                ...classes.map((c) => registerUrl(c.cls.id)),
                ...lessons.map((l) => lessonUrl(l.lesson.classId, l.lesson.periodId)),
              ]
            : []
        }
        basePath={base}
      />
      <PageBar>
        <FilterForm action={base} label="Choose day">
          <FilterDate name="date" label="Day" value={date} max={today} />
        </FilterForm>
        <p className="text-sm text-ink-3 tabular-nums">
          {[
            date === today ? "Today" : weekday.format(new Date(`${date}T00:00:00Z`)),
            term?.name,
            classes.length > 0 && `${taken} of ${classes.length} class registers taken`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </PageBar>

      {!term ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="Not a school day"
          description="Not a term day. Terms are set in Settings, Calendar."
        />
      ) : classes.length === 0 && lessons.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="No classes"
          description={
            lessonDay.enabled
              ? "You take registers for your own class and the lessons you teach."
              : "Ask the head teacher to assign you a class."
          }
        />
      ) : (
        <>
          {lock && <Alert>{lock}</Alert>}
          {lessonDay.missed && lessonDay.missed.length > 0 && <MissedLessons missed={lessonDay.missed} />}
          {classes.length > 0 && (
            <ClassRegisters titled={lessonDay.enabled}>
              <TableFrame>
                <Table>
                  <caption className="sr-only">Registers for {formatCalendarDate(date)}</caption>
                  <THead>
                    <tr>
                      <TH>Class</TH>
                      <TH>Register</TH>
                      <TH className="hidden sm:table-cell">Absent</TH>
                      <TH className="hidden md:table-cell">Taken by</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {classes.map(({ cls, students, register }) => (
                      <TR key={cls.id}>
                        <TD>
                          {/* A plain link: a full page load can be answered offline by the saved page. */}
                          <a
                            href={registerUrl(cls.id)}
                            className="font-medium text-ink hover:text-accent hover:underline"
                          >
                            {cls.name}
                          </a>
                          <span className="block text-sm text-ink-3">
                            {students} {students === 1 ? "student" : "students"}
                          </span>
                        </TD>
                        <TD>
                          {!register ? (
                            <StatusText tone="neutral">Not taken</StatusText>
                          ) : register.marked < students ? (
                            <StatusText tone="caution">
                              {register.marked} of {students} marked
                            </StatusText>
                          ) : (
                            <StatusText tone="positive">Taken</StatusText>
                          )}
                        </TD>
                        <TD className="hidden tabular-nums sm:table-cell">
                          {register ? register.counts.absent + register.counts.excused : "—"}
                          {register && register.counts.late ? (
                            <span className="text-sm text-ink-3"> · {register.counts.late} late</span>
                          ) : null}
                        </TD>
                        <TD className="hidden md:table-cell">
                          {register ? (
                            <>
                              {register.takenBy ?? "—"}
                              <span className="block text-sm text-ink-3">
                                {formatDateTime(register.updatedAt, ctx.tenant.timezone)}
                              </span>
                            </>
                          ) : (
                            <span className="text-ink-3">—</span>
                          )}
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableFrame>
            </ClassRegisters>
          )}
          {lessonDay.enabled && (
            <LessonRegisters
              lessons={lessons}
              lessonUrl={lessonUrl}
              timetableHref={schoolPath(slug, "timetable")}
            />
          )}
        </>
      )}
    </div>
  );
}

/** The class registers' table; it needs its own title only when lesson registers stand under it. */
function ClassRegisters({ titled, children }: { titled: boolean; children: ReactNode }) {
  return titled ? <Section title="Classes">{children}</Section> : children;
}

/** For academic staff: who was at school but not in a lesson. */
function MissedLessons({ missed }: { missed: MissedLesson[] }) {
  return (
    <section className="space-y-2 rounded-lg border border-caution/30 bg-caution-soft p-4">
      <h2 className="text-base font-semibold text-ink">At school but missed a lesson</h2>
      <ul className="space-y-1 text-base">
        {missed.map((m) => (
          <li key={m.studentId}>
            <span className="font-medium text-ink">{m.name}</span>{" "}
            <span className="text-ink-3">({m.className})</span>: {m.lessons.join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The day's timetabled lessons this member takes a register for. */
function LessonRegisters({
  lessons,
  lessonUrl,
  timetableHref,
}: {
  lessons: LessonSummary[];
  lessonUrl: (classId: string, periodId: string) => string;
  timetableHref: string;
}) {
  return (
    <Section title="Lessons">
      {lessons.length === 0 ? (
        <p className="text-base text-ink-3">
          No lessons on the{" "}
          <a href={timetableHref} className="text-accent hover:underline">
            timetable
          </a>{" "}
          this day.
        </p>
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Lesson registers</caption>
            <THead>
              <tr>
                <TH>Lesson</TH>
                <TH>Register</TH>
                <TH className="hidden sm:table-cell">Absent</TH>
                <TH className="hidden md:table-cell">Teacher</TH>
              </tr>
            </THead>
            <TBody>
              {lessons.map(({ lesson, students, register }) => (
                <TR key={`${lesson.classId}:${lesson.periodId}`}>
                  <TD>
                    <a
                      href={lessonUrl(lesson.classId, lesson.periodId)}
                      className="font-medium text-ink hover:text-accent hover:underline"
                    >
                      {lesson.subjectName}, {lesson.className}
                    </a>
                    <span className="block text-sm text-ink-3 tabular-nums">
                      {lesson.periodName}, {lesson.startsAt}–{lesson.endsAt}
                    </span>
                  </TD>
                  <TD>
                    {!register ? (
                      <StatusText tone="neutral">Not taken</StatusText>
                    ) : register.marked < students ? (
                      <StatusText tone="caution">
                        {register.marked} of {students} marked
                      </StatusText>
                    ) : (
                      <StatusText tone="positive">Taken</StatusText>
                    )}
                  </TD>
                  <TD className="hidden tabular-nums sm:table-cell">{register ? register.absent : "—"}</TD>
                  <TD className="hidden md:table-cell">
                    {lesson.teacherName ?? <span className="text-ink-3">—</span>}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </Section>
  );
}

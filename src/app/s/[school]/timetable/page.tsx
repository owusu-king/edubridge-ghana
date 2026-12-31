import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock } from "lucide-react";
import { LessonText, TimetableGrid } from "@/components/timetable/timetable-grid";
import { TermPicker } from "@/components/term-picker";
import { buttonStyles } from "@/components/ui/button";
import { FilterSelect } from "@/components/ui/filters";
import { EmptyState, PageBar, PageHeader } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { seesAllClasses } from "@/server/assessment/access";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import {
  getTeacherTimetable,
  getTimetableOverview,
  type TimetableOverview,
} from "@/server/timetable/service";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { chooseTerm, termQuery } from "@/web/terms";
import type { TenantContext } from "@/server/tenancy/service";
import { copyTimetableAction, removePeriodAction, savePeriodAction } from "./actions";
import { AddPeriodDialog, CopyTimetableDialog, PeriodMenu } from "./timetable-controls";

export const metadata: Metadata = { title: "Timetable" };

type View = "classes" | "lessons" | "day";

/**
 * Timetables, one view at a time: the classes whose timetables the member can open, their own lessons (or, for
 * academic staff, any teacher's), and for those who plan them, the school day's periods.
 */
export default async function TimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ term?: string; teacher?: string; view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "timetable.view")) notFound();
  const slug = ctx.tenant.slug;
  const { terms, term } = await chooseTerm(ctx, search.term);
  if (!term)
    return (
      <div className="space-y-6">
        <PageHeader title="Timetable" />
        <EmptyState
          icon={<CalendarClock />}
          title="No terms yet"
          description="Add your academic year and terms first."
        />
      </div>
    );
  const overview = await getTimetableOverview(db(), ctx, term.id);
  if (!overview) notFound();

  const { canManage, periods } = overview;
  // Those who plan start from the classes; a teacher from their own week.
  const wanted = search.view ?? (search.teacher ? "lessons" : canManage ? "classes" : "lessons");
  const view: View = wanted === "day" && canManage ? "day" : wanted === "lessons" ? "lessons" : "classes";
  const base = schoolPath(slug, "timetable");
  const tab = (id: View, label: string) => ({
    id,
    label,
    href: `${base}${termQuery(term.id)}&view=${id}`,
  });
  const tabs = [
    ...(canManage ? [] : [tab("lessons", seesAllClasses(ctx) ? "Teachers" : "Your lessons")]),
    tab("classes", "Classes"),
    ...(canManage ? [tab("lessons", "Teachers"), tab("day", "School day")] : []),
  ];
  const picker = <TermPicker action={base} view={view} terms={terms} termId={term.id} />;
  const notSetUp = periods.length === 0 && (
    <EmptyState
      icon={<CalendarClock />}
      title="School day not set up"
      description={
        canManage ? "Add periods and breaks, then plan lessons." : "Academic staff add the periods first."
      }
      action={
        canManage && (
          <Link href={tab("day", "").href as Route} className={buttonStyles("primary")}>
            Set up the school day
          </Link>
        )
      }
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Timetable" />
      <Tabs label="Timetable" tabs={tabs} current={view} />

      {view === "day" ? (
        <SchoolDay slug={slug} overview={overview} />
      ) : view === "lessons" ? (
        notSetUp || (
          <Lessons
            ctx={ctx}
            overview={overview}
            base={base}
            terms={terms}
            term={term}
            teacherId={search.teacher}
          />
        )
      ) : (
        <>
          <PageBar
            actions={
              canManage &&
              terms.length > 1 &&
              periods.length > 0 && (
                <CopyTimetableDialog
                  action={copyTimetableAction.bind(null, slug, term.id)}
                  into={term.label}
                  terms={terms.filter((t) => t.id !== term.id).map((t) => ({ id: t.id, label: t.label }))}
                />
              )
            }
          >
            {picker}
          </PageBar>
          {notSetUp || <Classes slug={slug} overview={overview} term={term} />}
        </>
      )}
    </div>
  );
}

type Term = { id: string; label: string; isCurrent: boolean };

function Classes({ slug, overview, term }: { slug: string; overview: TimetableOverview; term: Term }) {
  const slots = overview.periods.filter((p) => p.kind === "lesson").length * 5;
  if (overview.classes.length === 0)
    return <EmptyState icon={<CalendarClock />} title="No classes" description="Your classes appear here." />;
  return (
    <TableFrame>
      <Table>
        <caption className="sr-only">Class timetables, {term.label}</caption>
        <THead>
          <tr>
            <TH>Class</TH>
            <TH className="hidden sm:table-cell">Campus</TH>
            <TH numeric>Lessons a week</TH>
          </tr>
        </THead>
        <TBody>
          {overview.classes.map((c) => (
            <TR key={c.id} className="relative">
              <TD>
                <Link
                  href={`${schoolPath(slug, `timetable/${c.id}`)}${termQuery(term.id)}` as Route}
                  className="font-medium text-ink after:absolute after:inset-0 hover:underline"
                >
                  {c.name}
                </Link>
                {c.levelName !== c.name && <span className="block text-sm text-ink-3">{c.levelName}</span>}
              </TD>
              <TD className="hidden sm:table-cell">{c.campusName}</TD>
              <TD numeric>
                {c.lessons}
                {slots > 0 && <span className="text-sm text-ink-3"> of {slots}</span>}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableFrame>
  );
}

/** One teacher's week: the member's own, or for academic staff, whoever they choose. */
async function Lessons({
  ctx,
  overview,
  base,
  terms,
  term,
  teacherId,
}: {
  ctx: TenantContext;
  overview: TimetableOverview;
  base: Route;
  terms: Term[];
  term: Term;
  teacherId?: string;
}) {
  const teacher = await getTeacherTimetable(db(), ctx, term.id, teacherId);
  const teachers = teacher?.teachers ?? [];
  const count = teacher?.lessons.length ?? 0;
  // The member shown first may not teach (a head teacher), so they are not in the list of teachers.
  const listed = teachers.some((t) => t.membershipId === teacher?.teacher.membershipId);
  return (
    <>
      <PageBar>
        <TermPicker action={base} view="lessons" terms={terms} termId={term.id}>
          {teachers.length > 0 && teacher && (
            <FilterSelect
              name="teacher"
              label="Teacher"
              value={listed ? teacher.teacher.membershipId : ""}
              className="max-sm:basis-full sm:min-w-48"
            >
              {!listed && <option value="">Choose a teacher</option>}
              {teachers.map((t) => (
                <option key={t.membershipId} value={t.membershipId}>
                  {t.name}
                </option>
              ))}
            </FilterSelect>
          )}
        </TermPicker>
        {count > 0 && (
          <p className="text-sm text-ink-3 tabular-nums">
            {count} {count === 1 ? "lesson" : "lessons"} a week
          </p>
        )}
      </PageBar>
      {!teacher || count === 0 ? (
        <EmptyState
          icon={<CalendarClock />}
          title={teachers.length > 0 && !listed ? "Choose a teacher" : "No lessons this term"}
          description={
            teachers.length > 0 && !listed
              ? "Their week appears here."
              : "Lessons planned on a class's timetable appear here."
          }
        />
      ) : (
        <TimetableGrid
          periods={overview.periods}
          caption={`${teacher.teacher.name}'s lessons, ${term.label}`}
          cell={(weekday, period) => {
            const lesson = teacher.lessons.find((l) => l.weekday === weekday && l.periodId === period.id);
            return lesson ? <LessonText title={lesson.subjectName} detail={lesson.className} /> : null;
          }}
        />
      )}
    </>
  );
}

/** The periods and breaks every class shares. */
function SchoolDay({ slug, overview }: { slug: string; overview: TimetableOverview }) {
  return (
    <>
      <PageBar actions={<AddPeriodDialog action={savePeriodAction.bind(null, slug, null)} />}>
        <p className="text-sm text-ink-3">Shared by every class and term.</p>
      </PageBar>
      {overview.periods.length === 0 ? (
        <EmptyState
          icon={<CalendarClock />}
          title="No periods yet"
          description="Add the first lesson or break of the day."
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">The school day</caption>
            <THead>
              <tr>
                <TH>Period</TH>
                <TH>Time</TH>
                <TH className="hidden sm:table-cell">Kind</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            <TBody>
              {overview.periods.map((p) => (
                <TR key={p.id}>
                  <TD className="font-medium text-ink">{p.name}</TD>
                  <TD className="tabular-nums">
                    {p.startsAt}–{p.endsAt}
                  </TD>
                  <TD className="hidden sm:table-cell">{p.kind === "break" ? "Break" : "Lesson"}</TD>
                  <TD className="w-px text-right">
                    <PeriodMenu
                      period={p}
                      save={savePeriodAction.bind(null, slug, p.id)}
                      remove={removePeriodAction.bind(null, slug, p.id)}
                    />
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </>
  );
}

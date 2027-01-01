import type { Metadata, Route } from "next";
import Link from "next/link";
import { CalendarDays, ChevronRight, Wallet } from "lucide-react";
import { Aging } from "@/components/overview/aging";
import {
  AttendanceSummary,
  EnrolmentSummary,
  FeesSummary,
  Headline,
  ReportCardSummary,
  type HeadlineItem,
} from "@/components/overview/summary-panel";
import { WeeklyCollections } from "@/components/overview/weekly-collections";
import { ScopePicker } from "@/components/overview/scope-picker";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { MoreMenu } from "@/components/ui/more-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { getCurrentTerm } from "@/server/academics/calendar";
import { pendingMove } from "@/server/academics/term-move";
import { seesAllClasses } from "@/server/assessment/access";
import { listAssessmentClasses } from "@/server/assessment/scores";
import { listLessonRegisters } from "@/server/attendance/lessons";
import { listRegisters } from "@/server/attendance/registers";
import { getTeacherTimetable } from "@/server/timetable/service";
import { isoWeekday } from "@/lib/timetable";
import { allowed } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { getOperationsNow, printsBoardSummary } from "@/server/dashboard/board-summary";
import { getOwedToday, getTermFinance } from "@/server/dashboard/finance";
import { countWaitingIndicators } from "@/server/early-warning/indicators";
import { narrowToCampus } from "@/server/fees/access";
import { getAttendanceOverview, getEnrolment } from "@/server/dashboard/school";
import { db } from "@/server/db/client";
import { METHOD_LABELS } from "@/server/fees/payments";
import { getSetupProgress } from "@/server/setup/progress";
import type { TenantContext } from "@/server/tenancy/service";
import { cn } from "@/lib/cn";
import { percent } from "@/lib/dashboard";
import { formatCalendarDate, greeting, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { STEP_INFO } from "@/web/setup-steps";
import { chooseTerm, termQuery, type TermOption } from "@/web/terms";

export const metadata: Metadata = { title: "Home" };

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GH", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(`${iso}T00:00:00Z`),
  );
const span = (from: string, to: string) =>
  from === to ? shortDate(from) : `${shortDate(from)} – ${shortDate(to)}`;
const rate = (value: number | null) => (value === null ? "—" : `${value}%`);

/** Home's tabs. The first is the day at a glance; the others hold the detail behind its figures. */
type View = "overview" | "fees" | "attendance" | "results" | "students";

/**
 * Home (R5-1): the school's money, attendance, results, students and operations for a term and
 * campus, each figure linked to its report, with a one-page board summary to download. It opens on the day at a
 * glance; the detail sits one tab away and is only loaded there (2026-12-28).
 */
export default async function HomePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ term?: string; campus?: string; view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { user, ctx } = await requireTenant(school);
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  const slug = ctx.tenant.slug;
  const today = todayIn(ctx.tenant.timezone);
  const { terms, term } = await chooseTerm(ctx, search.term);
  const lead = seesAllClasses(ctx);
  const teacherOnly = allowed(ctx, "attendance.take") && !lead;
  const firstName = user.name.split(" ")[0] ?? user.name;
  // OVR-01: the figures for one campus, with exactly the scope a member of that campus has.
  const campuses =
    !teacherOnly && (allowed(ctx, "fees.view") || allowed(ctx, "students.view_all"))
      ? (await listCampuses(db(), ctx)).filter((c) => c.status === "active")
      : [];
  const scoped = narrowToCampus(ctx, campuses.length > 1 ? search.campus : null);
  const campus = scoped === ctx ? null : (campuses.find((c) => c.id === search.campus) ?? null);
  const reportQuery = (extra: Record<string, string>) =>
    `?${new URLSearchParams({ ...(campus ? { campus: campus.id } : {}), ...extra }).toString()}`;

  const seesFees = allowed(ctx, "fees.view");
  const seesStudents = allowed(ctx, "students.view_all");
  const seesAttendance = lead && allowed(ctx, "attendance.take");
  const seesResults = lead && allowed(ctx, "assessment.enter");
  // The address of a tab, for the term and campus being looked at.
  const viewHref = (id: View) => {
    const query = new URLSearchParams({
      ...(id === "overview" ? {} : { view: id }),
      ...(search.term && term ? { term: term.id } : {}),
      ...(campus ? { campus: campus.id } : {}),
    }).toString();
    return `${schoolPath(slug)}${query ? `?${query}` : ""}`;
  };
  const tabs = term
    ? (
        [
          ["overview", "Overview", true],
          ["fees", "Fees", seesFees],
          ["attendance", "Attendance", seesAttendance],
          ["results", "Report cards", seesResults],
          ["students", "Students", seesStudents],
        ] as const
      )
        .filter(([, , shown]) => shown)
        .map(([id, label]) => ({ id, label, href: viewHref(id) }))
    : [];
  const view: View = tabs.find((t) => t.id === search.view)?.id ?? "overview";
  const on = (...views: View[]) => views.includes(view);

  const [setup, finance, owed, enrolment, attendance, assessment, operations, currentTerm, toReview] =
    await Promise.all([
      on("overview") ? getSetupProgress(db(), ctx) : null,
      seesFees && term && on("overview", "fees") ? getTermFinance(db(), scoped, term.id) : null,
      seesFees && on("overview", "fees") ? getOwedToday(db(), scoped) : null,
      seesStudents && term && on("overview", "students") ? getEnrolment(db(), scoped, term.id) : null,
      seesAttendance && term && on("overview", "attendance")
        ? getAttendanceOverview(db(), scoped, term.id, today)
        : null,
      seesResults && term && on("results") ? listAssessmentClasses(db(), ctx, term.id) : null,
      teacherOnly || !on("overview") ? null : getOperationsNow(db(), ctx),
      getCurrentTerm(db(), ctx),
      teacherOnly || !on("overview") ? null : countWaitingIndicators(db(), ctx),
    ]);
  const move =
    on("overview") && allowed(ctx, "academics.manage") && ctx.campusIds === null
      ? await pendingMove(db(), ctx)
      : null;
  // Only what is waiting for someone: a quiet school shows a short list, not a wall of noughts.
  const waiting = (
    [
      ["Urgent repairs", operations?.maintenanceUrgent, "inventory/maintenance", "critical"],
      ["Boarders overdue back", operations?.exeatsOverdue, "boarding/exeats", "critical"],
      ["Pickups refused today", operations?.pickupsRefusedToday, "pickup", "critical"],
      ["Bus trips not confirmed", operations?.tripsNotConfirmed, "transport/trips", "caution"],
      ["Early-warning reviews waiting", toReview, "early-warning", "caution"],
      ["Leave waiting", operations?.leaveWaiting, "leave", "caution"],
      ["Purchases waiting", operations?.purchasesWaiting, "inventory/purchases", "caution"],
      ["Repairs open", operations?.maintenanceOpen, "inventory/maintenance", "neutral"],
      ["Library books overdue", operations?.libraryOverdue, "library/loans", "neutral"],
      ["Visitors on site", operations?.visitorsOnSite, "visitors", "neutral"],
    ] as const
  ).flatMap(([label, count, segment, tone]) =>
    count ? [{ label, count, href: schoolPath(slug, segment), tone }] : [],
  );
  const headline: HeadlineItem[] = [];
  if (finance)
    headline.push({
      label: "Collected",
      value: showMoney(finance.collected?.totalPesewas ?? 0),
      note:
        finance.collectionRate === null
          ? "No fees billed yet"
          : `${finance.collectionRate}% of the term's fees`,
      href: viewHref("fees"),
      ring:
        finance.collectionRate === null
          ? undefined
          : {
              label: "Collection rate",
              value: finance.collectionRate,
              display: `${finance.collectionRate}%`,
              tone: "accent",
            },
    });
  if (owed)
    headline.push({
      label: "Owed today",
      value: showMoney(owed.totalPesewas),
      note: `${owed.students} ${owed.students === 1 ? "student" : "students"}`,
      href: term ? viewHref("fees") : schoolPath(slug, "fees/owing"),
    });
  if (attendance)
    headline.push({
      label: "Attendance",
      value: rate(attendance.rate),
      note: attendance.today
        ? `${attendance.today.taken} of ${attendance.today.classes} registers today`
        : "This term",
      href: viewHref("attendance"),
      ring:
        attendance.rate === null
          ? undefined
          : {
              label: "Attendance this term",
              value: attendance.rate,
              display: `${attendance.rate}%`,
              tone: attendance.rate < attendance.concernPercent ? "caution" : "positive",
            },
    });
  if (enrolment)
    headline.push({
      label: "Students",
      value: String(enrolment.total),
      note: `${enrolment.female} girls, ${enrolment.male} boys`,
      href: viewHref("students"),
    });
  const scopeQuery = term
    ? new URLSearchParams({ term: term.id, ...(campus ? { campus: campus.id } : {}) }).toString()
    : "";
  const reports = [
    ...(term && printsBoardSummary(ctx)
      ? [
          {
            label: "Board summary",
            href: `${schoolPath(slug, "board-summary")}?${scopeQuery}`,
            download: true,
          },
        ]
      : []),
    ...(term && allowed(ctx, "drafting.board_report")
      ? [{ label: "Board report", href: `${schoolPath(slug, "board-report")}?${scopeQuery}` }]
      : []),
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-5">
        <PageHeader
          title={`${greeting(ctx.tenant.timezone)}, ${firstName}`}
          description={
            term &&
            (currentTerm && currentTerm.id === term.id
              ? `${currentTerm.name}, ${currentTerm.yearName} · ${formatCalendarDate(currentTerm.startsOn)} – ${formatCalendarDate(currentTerm.endsOn)}`
              : term.label)
          }
          actions={
            teacherOnly ? null : (
              <>
                {((terms.length > 1 && term) || campuses.length > 1) && (
                  <ScopePicker
                    action={schoolPath(slug)}
                    view={view}
                    terms={terms}
                    termId={term?.id ?? null}
                    campuses={campuses}
                    campusId={campus?.id ?? null}
                  />
                )}
                <MoreMenu label="Reports" items={reports} />
              </>
            )
          }
        />
        <Tabs label="Home" tabs={tabs} current={view} />
      </div>

      {move && (
        <section
          aria-labelledby="move-heading"
          className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="min-w-0">
            <h2 id="move-heading" className="text-base font-semibold text-ink">
              No one is in a {move.to.name} class yet
            </h2>
            <p className="text-sm text-ink-3">Fees, registers and report cards wait for this.</p>
          </div>
          <Link
            href={`${schoolPath(slug, "classes/move")}?from=${move.from.id}&to=${move.to.id}` as Route}
            className={buttonStyles("primary")}
          >
            Move students
          </Link>
        </section>
      )}

      {setup && !setup.complete && <SetupPanel slug={slug} progress={setup} />}

      <Headline items={on("overview") ? headline : []} />

      {on("overview") && (finance?.period || operations) && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          {finance?.period && (
            <WeeklyCollections
              title="Collected each week"
              currency={ctx.tenant.currencyCode}
              caption={`Money collected each week, ${span(finance.period.from, finance.period.to)}`}
              weeks={finance.weeks.map((w) => ({
                ...w,
                label: span(w.from, w.to),
                href: `${schoolPath(slug, "fees/payments")}?from=${w.from}&to=${w.to}`,
              }))}
            />
          )}
          {operations && (
            <Section title="Needs attention">
              {waiting.length === 0 ? (
                <p className="text-sm text-ink-3">Nothing is waiting.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line" aria-label="Needs attention">
                  {waiting.map((item) => (
                    <li key={item.label} className="px-0">
                      <Link
                        href={item.href}
                        className="flex min-h-11 items-center gap-3 px-5 text-base text-ink transition-colors hover:bg-subtle focus-visible:-outline-offset-2"
                      >
                        <span
                          aria-hidden="true"
                          className={cn(
                            "size-2 shrink-0 rounded-full",
                            item.tone === "critical"
                              ? "bg-critical"
                              : item.tone === "caution"
                                ? "bg-caution"
                                : "bg-line-strong",
                          )}
                        />
                        <span className="min-w-0 flex-1">{item.label}</span>
                        <span className="min-w-7 rounded-full bg-subtle px-2 text-center text-sm font-medium tabular-nums">
                          {item.count}
                        </span>
                        <ChevronRight
                          aria-hidden="true"
                          className="size-4 shrink-0 text-ink-3"
                          strokeWidth={1.75}
                        />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}
        </div>
      )}

      {on("overview") && allowed(ctx, "timetable.view") && (
        <TeacherLessons ctx={ctx} today={today} term={term} />
      )}

      {on("overview") && teacherOnly && <TeacherClasses ctx={ctx} today={today} term={term} />}

      {on("fees") && finance && (
        <>
          {!finance.period ? (
            <EmptyState
              icon={<CalendarDays />}
              title="This term has not started"
              description="Payments made since last term ended will appear here."
            />
          ) : finance.billedPesewas === 0 && finance.owedAtStartPesewas === 0 && !finance.collected?.count ? (
            <EmptyState
              icon={<Wallet />}
              title="No fees billed yet"
              description="Collections and arrears appear once the term is billed."
              action={
                allowed(ctx, "fees.manage") && (
                  <Link
                    href={`${schoolPath(slug, "fees")}${termQuery(finance.term.id)}` as Route}
                    className={buttonStyles("primary")}
                  >
                    Open fees
                  </Link>
                )
              }
            />
          ) : (
            <div className="space-y-6">
              <FeesSummary
                rate={finance.collectionRate}
                rateNote={
                  finance.collectionRate === null
                    ? "Shown once fees are billed"
                    : finance.collectionRateBasis === "billed"
                      ? "Of this term's fees"
                      : `Of ${showMoney(finance.owedAtStartPesewas)} owed at the start plus the term's fees`
                }
                figures={[
                  {
                    label: "Billed for the term",
                    value: showMoney(finance.billedPesewas),
                    href: campus
                      ? `${schoolPath(slug, "fees/reports")}${reportQuery({ term: finance.term.id })}`
                      : `${schoolPath(slug, "fees")}${termQuery(finance.term.id)}`,
                    note: "Charges less discounts",
                  },
                  {
                    label: "Collected",
                    value: showMoney(finance.collected?.totalPesewas ?? 0),
                    href: campus
                      ? `${schoolPath(slug, "fees/reports")}${reportQuery({ from: finance.period.from, to: finance.period.to })}`
                      : `${schoolPath(slug, "fees/payments")}?from=${finance.period.from}&to=${finance.period.to}`,
                    note:
                      finance.earlyPesewas > 0
                        ? `Includes ${showMoney(finance.earlyPesewas)} paid before the term began`
                        : `${finance.collected?.count ?? 0} payments, ${span(finance.period.from, finance.period.to)}`,
                  },
                  {
                    label: "Paid after a reminder",
                    value:
                      finance.reminders.reminded === 0
                        ? "—"
                        : `${finance.reminders.paid} of ${finance.reminders.reminded}`,
                    href: schoolPath(slug, "fees/owing"),
                    note:
                      finance.reminders.reminded === 0
                        ? "No reminders sent"
                        : `Paid ${showMoney(finance.reminders.paidPesewas)} within a week`,
                  },
                ]}
              />
              <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <WeeklyCollections
                  title="Collected each week"
                  currency={ctx.tenant.currencyCode}
                  caption={`Money collected each week, ${span(finance.period.from, finance.period.to)}`}
                  weeks={finance.weeks.map((w) => ({
                    ...w,
                    label: span(w.from, w.to),
                    href: `${schoolPath(slug, "fees/payments")}?from=${w.from}&to=${w.to}`,
                  }))}
                />
                <Section title="How families paid">
                  {finance.collected && finance.collected.count > 0 ? (
                    <TableFrame>
                      <Table>
                        <caption className="sr-only">Money collected by payment method</caption>
                        <THead>
                          <tr>
                            <TH>Method</TH>
                            <TH numeric>Collected</TH>
                            <TH numeric>Share</TH>
                          </tr>
                        </THead>
                        <TBody>
                          {finance.collected.byMethod.map((m) => (
                            <TR key={m.method}>
                              <TD className="text-ink">{METHOD_LABELS[m.method]}</TD>
                              <TD numeric>{showMoney(m.totalPesewas)}</TD>
                              <TD numeric>
                                {rate(percent(m.totalPesewas, finance.collected!.totalPesewas))}
                              </TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </TableFrame>
                  ) : (
                    <p className="text-sm text-ink-3">No payments yet this term.</p>
                  )}
                </Section>
              </div>
            </div>
          )}
        </>
      )}

      {on("fees") && owed && (
        <Section
          title="Owed today"
          help="Across every term. Payments settle the oldest charges first."
          aside={
            <Link
              href={schoolPath(slug, "fees/owing")}
              className="text-sm font-medium text-accent hover:underline"
            >
              Who owes what
            </Link>
          }
        >
          {owed.students === 0 ? (
            <p className="text-base text-ink-2">Nothing owed today.</p>
          ) : (
            <div className="grid gap-6 lg:grid-cols-[16rem_minmax(0,1fr)] lg:items-start">
              <div>
                <Link
                  href={schoolPath(slug, "fees/owing")}
                  className="font-display text-2xl text-ink decoration-line-strong underline-offset-4 hover:text-accent hover:underline"
                >
                  {showMoney(owed.totalPesewas)}
                </Link>
                <p className="mt-1 text-sm text-ink-3">
                  Owed by {owed.students} {owed.students === 1 ? "student" : "students"}
                </p>
              </div>
              <Aging
                currency={ctx.tenant.currencyCode}
                buckets={owed.buckets}
                totalPesewas={owed.totalPesewas}
              />
            </div>
          )}
        </Section>
      )}

      {on("attendance") &&
        attendance &&
        (attendance.totals.open === 0 && !attendance.today ? (
          <p className="text-base text-ink-2">No registers taken yet.</p>
        ) : (
          <>
            <AttendanceSummary
              rate={attendance.rate}
              absentDays={attendance.totals.absent + attendance.totals.excused}
              today={attendance.today}
              concernPercent={attendance.concernPercent}
              concernMinDays={attendance.concernMinDays}
              concernCount={attendance.concernCount}
              classes={attendance.classes.length}
              registersHref={schoolPath(slug, "attendance")}
            />
            <div className="grid gap-6 lg:grid-cols-2">
              <Section
                title="Attendance by class"
                help="Registers so far this term. Late counts as attending."
                aside={
                  <Link
                    href={schoolPath(slug, "attendance")}
                    className="text-sm font-medium text-accent hover:underline"
                  >
                    Registers
                  </Link>
                }
              >
                <TableFrame>
                  <Table>
                    <caption className="sr-only">Attendance by class this term</caption>
                    <THead>
                      <tr>
                        <TH>Class</TH>
                        <TH className="text-right">Registers</TH>
                        <TH className="text-right">Attendance</TH>
                      </tr>
                    </THead>
                    <TBody>
                      {attendance.classes.map((c) => (
                        <TR key={c.id}>
                          <TD>
                            <span className="font-medium text-ink">{c.name}</span>
                            <span className="block text-sm text-ink-3">
                              {c.students} {c.students === 1 ? "student" : "students"}
                            </span>
                          </TD>
                          <TD className="text-right tabular-nums">{c.registers}</TD>
                          <TD className="text-right tabular-nums">{rate(c.rate)}</TD>
                        </TR>
                      ))}
                    </TBody>
                  </Table>
                </TableFrame>
              </Section>
              <Section title="Students to follow up">
                {attendance.concerns.length === 0 ? (
                  <p className="text-sm text-ink-3">
                    No one is below {attendance.concernPercent}% this term.
                  </p>
                ) : (
                  <>
                    <TableFrame>
                      <Table>
                        <caption className="sr-only">
                          Students below {attendance.concernPercent}% attendance
                        </caption>
                        <THead>
                          <tr>
                            <TH>Student</TH>
                            <TH className="text-right">Days away</TH>
                            <TH className="text-right">Attendance</TH>
                          </tr>
                        </THead>
                        <TBody>
                          {attendance.concerns.map((s) => (
                            <TR key={s.id}>
                              <TD>
                                <Link
                                  href={schoolPath(slug, `students/${s.id}`)}
                                  className="font-medium text-ink hover:text-accent hover:underline"
                                >
                                  {s.name}
                                </Link>
                                <span className="block text-sm text-ink-3">{s.className}</span>
                              </TD>
                              <TD className="text-right tabular-nums">
                                {s.totals.absent + s.totals.excused} of {s.totals.open}
                              </TD>
                              <TD className="text-right tabular-nums">{s.rate}%</TD>
                            </TR>
                          ))}
                        </TBody>
                      </Table>
                    </TableFrame>
                    {attendance.concernCount > attendance.concerns.length && (
                      <p className="text-sm text-ink-3">
                        Lowest {attendance.concerns.length} of {attendance.concernCount}.
                      </p>
                    )}
                  </>
                )}
              </Section>
            </div>
          </>
        ))}

      {on("results") && assessment?.classes.length === 0 && (
        <p className="text-base text-ink-3">No classes this term.</p>
      )}
      {assessment && assessment.classes.length > 0 && (
        <ReportCardProgress
          classes={assessment.classes}
          href={`${schoolPath(slug, "assessment")}${termQuery(assessment.term.id)}` as Route}
        />
      )}

      {on("students") &&
        enrolment &&
        (enrolment.total === 0 ? (
          <p className="text-base text-ink-2">No students in classes this term.</p>
        ) : (
          <>
            <EnrolmentSummary
              total={enrolment.total}
              female={enrolment.female}
              male={enrolment.male}
              levels={enrolment.levels}
              studentsHref={schoolPath(slug, "students")}
              classesHref={schoolPath(slug, "classes")}
            />
            <Section
              title="Students by level"
              aside={
                <Link
                  href={schoolPath(slug, "students")}
                  className="text-sm font-medium text-accent hover:underline"
                >
                  All students
                </Link>
              }
            >
              <ul
                className="divide-y divide-line border-y border-line"
                aria-label="Students in classes by level"
              >
                {enrolment.levels.map((l) => (
                  <li
                    key={l.id}
                    className="grid grid-cols-[7rem_minmax(0,1fr)_2.5rem] items-center gap-4 py-2.5 text-base"
                  >
                    <span className="truncate text-ink">{l.name}</span>
                    <span aria-hidden="true" className="h-2 rounded-full bg-subtle">
                      <span
                        className="block h-2 rounded-full bg-series"
                        style={{
                          width: `${(l.total / Math.max(1, ...enrolment.levels.map((x) => x.total))) * 100}%`,
                        }}
                      />
                    </span>
                    <span className="text-right text-ink tabular-nums">{l.total}</span>
                  </li>
                ))}
              </ul>
            </Section>
          </>
        ))}
    </div>
  );
}

function SetupPanel({
  slug,
  progress,
}: {
  slug: string;
  progress: NonNullable<Awaited<ReturnType<typeof getSetupProgress>>>;
}) {
  const next = progress.applicable.find((s) => progress.steps[s].status !== "done")!;
  return (
    <section
      aria-labelledby="setup-heading"
      className="flex flex-col gap-3 rounded-lg border border-line bg-surface px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between sm:px-5"
    >
      <div className="min-w-0">
        <h2 id="setup-heading" className="text-base font-semibold text-ink">
          Finish setting up: {progress.done} of {progress.required} steps done
        </h2>
        <p className="text-sm text-ink-3">
          Next: {STEP_INFO[next].title.charAt(0).toLowerCase() + STEP_INFO[next].title.slice(1)}
        </p>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={`${schoolPath(slug, "setup")}?path=switch` as Route} className={buttonStyles("ghost")}>
          Moving from another system?
        </Link>
        <Link href={schoolPath(slug, "setup")} className={buttonStyles("primary")}>
          Continue setup
        </Link>
      </div>
    </section>
  );
}

type AssessmentClasses = NonNullable<Awaited<ReturnType<typeof listAssessmentClasses>>>["classes"];

function ReportCardProgress({ classes, href }: { classes: AssessmentClasses; href: Route }) {
  const students = classes.reduce((n, c) => n + c.students, 0);
  const published = classes.reduce((n, c) => n + c.published, 0);
  const complete = classes.filter((c) => c.subjects > 0 && c.completeSheets === c.subjects).length;
  return (
    <div className="space-y-6">
      <ReportCardSummary
        complete={complete}
        classes={classes.length}
        published={published}
        students={students}
      />
      <Section
        title="Marks by class"
        aside={
          <Link href={href} className="text-sm font-medium text-accent hover:underline">
            Assessment
          </Link>
        }
      >
        <TableFrame>
          <Table>
            <caption className="sr-only">Marks and report cards by class</caption>
            <THead>
              <tr>
                <TH>Class</TH>
                <TH>Marks</TH>
                <TH className="text-right">Published</TH>
              </tr>
            </THead>
            <TBody>
              {classes.map((c) => (
                <TR key={c.cls.id}>
                  <TD className="font-medium text-ink">{c.cls.name}</TD>
                  <TD>
                    {c.subjects === 0 ? (
                      <StatusText tone="neutral">No subjects</StatusText>
                    ) : c.completeSheets === c.subjects ? (
                      <StatusText tone="positive">All {c.subjects} subjects</StatusText>
                    ) : (
                      <StatusText tone="caution">
                        {c.completeSheets} of {c.subjects} subjects
                      </StatusText>
                    )}
                  </TD>
                  <TD className="text-right tabular-nums">
                    {c.published} of {c.students}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      </Section>
    </div>
  );
}

/**
 * A teacher's lessons today from the timetable, in order, with each lesson register's state when the school
 * takes lesson registers. Nothing shows on a day without lessons.
 */
async function TeacherLessons({
  ctx,
  today,
  term,
}: {
  ctx: TenantContext;
  today: string;
  term: TermOption | null;
}) {
  if (!term?.isCurrent) return null;
  const timetable = await getTeacherTimetable(db(), ctx, term.id);
  const weekday = isoWeekday(today);
  const order = new Map(timetable?.periods.map((p, i) => [p.id, i]) ?? []);
  const lessons = (timetable?.lessons ?? [])
    .filter((l) => l.weekday === weekday)
    .sort((a, b) => (order.get(a.periodId) ?? 0) - (order.get(b.periodId) ?? 0));
  if (!timetable || lessons.length === 0) return null;
  const day = allowed(ctx, "attendance.take") ? await listLessonRegisters(db(), ctx, today) : null;
  if (day && (!day.term || day.term.holiday)) return null;
  const slug = ctx.tenant.slug;
  return (
    <Section
      title="Your lessons today"
      description={`${formatCalendarDate(today)}. ${lessons.length} ${lessons.length === 1 ? "lesson" : "lessons"}.`}
      aside={
        <Link href={schoolPath(slug, "timetable") as Route} className="text-sm text-accent hover:underline">
          Timetable
        </Link>
      }
    >
      <TableFrame>
        <Table>
          <caption className="sr-only">Your lessons today</caption>
          <THead>
            <tr>
              <TH>Time</TH>
              <TH>Lesson</TH>
              {day?.enabled && <TH>Register</TH>}
            </tr>
          </THead>
          <TBody>
            {lessons.map((l) => {
              const period = timetable.periods.find((p) => p.id === l.periodId);
              const register = day?.lessons.find(
                (x) => x.lesson.classId === l.classId && x.lesson.periodId === l.periodId,
              );
              return (
                <TR key={l.id}>
                  <TD className="tabular-nums">
                    {period?.startsAt}–{period?.endsAt}
                    <span className="block text-sm text-ink-3">{period?.name}</span>
                  </TD>
                  <TD>
                    <span className="font-medium text-ink">{l.subjectName}</span>
                    <span className="block text-sm text-ink-3">{l.className}</span>
                  </TD>
                  {day?.enabled && (
                    <TD>
                      <a
                        href={`${schoolPath(slug, `attendance/${l.classId}/lessons/${l.periodId}`)}?date=${today}`}
                        className="text-accent hover:underline"
                      >
                        {!register?.register
                          ? "Take the register"
                          : register.register.marked < register.students
                            ? `${register.register.marked} of ${register.students} marked`
                            : "Taken"}
                      </a>
                    </TD>
                  )}
                </TR>
              );
            })}
          </TBody>
        </Table>
      </TableFrame>
    </Section>
  );
}

/** A class teacher's day: their classes' registers today and how far marks have got this term. */
async function TeacherClasses({
  ctx,
  today,
  term,
}: {
  ctx: TenantContext;
  today: string;
  term: TermOption | null;
}) {
  const slug = ctx.tenant.slug;
  const current = term?.isCurrent ? term : null;
  const [registers, marks] = await Promise.all([
    listRegisters(db(), ctx, today),
    current && allowed(ctx, "assessment.enter") ? listAssessmentClasses(db(), ctx, current.id) : null,
  ]);
  const ids = [
    ...new Set([...registers.classes.map((c) => c.cls.id), ...(marks?.classes.map((c) => c.cls.id) ?? [])]),
  ];
  return (
    <Section
      title="Your classes"
      description={`${formatCalendarDate(today)}${registers.term ? ` · ${registers.term.name}` : ""}`}
    >
      {ids.length === 0 ? (
        <EmptyState
          icon={<CalendarDays />}
          title="No classes yet"
          description="Ask the head teacher to assign you a class or subject."
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Your classes today</caption>
            <THead>
              <tr>
                <TH>Class</TH>
                <TH>Today&apos;s register</TH>
                <TH className="hidden sm:table-cell">Marks this term</TH>
              </tr>
            </THead>
            <TBody>
              {ids.map((id) => {
                const reg = registers.classes.find((c) => c.cls.id === id);
                const mark = marks?.classes.find((c) => c.cls.id === id);
                const name = reg?.cls.name ?? mark?.cls.name ?? "";
                return (
                  <TR key={id}>
                    <TD>
                      <span className="font-medium text-ink">{name}</span>
                      {reg && (
                        <span className="block text-sm text-ink-3">
                          {reg.students} {reg.students === 1 ? "student" : "students"}
                        </span>
                      )}
                    </TD>
                    <TD>
                      {!registers.term ? (
                        <span className="text-ink-3">Not a school day</span>
                      ) : !reg ? (
                        <span className="text-ink-3">—</span>
                      ) : (
                        <a
                          href={`${schoolPath(slug, `attendance/${id}`)}?date=${today}`}
                          className="text-accent hover:underline"
                        >
                          {!reg.register
                            ? "Take the register"
                            : reg.register.marked < reg.students
                              ? `${reg.register.marked} of ${reg.students} marked`
                              : "Taken"}
                        </a>
                      )}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {!mark || mark.subjects === 0 ? (
                        <span className="text-ink-3">—</span>
                      ) : (
                        <Link
                          href={
                            `${schoolPath(slug, `assessment/${id}`)}${termQuery(marks!.term.id)}` as Route
                          }
                          className="text-accent hover:underline"
                        >
                          {mark.completeSheets} of {mark.subjects} complete
                        </Link>
                      )}
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </Section>
  );
}

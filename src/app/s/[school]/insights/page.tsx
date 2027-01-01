import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Figures } from "@/components/overview/figures";
import { ProgressRings, type Ring } from "@/components/charts/rings-interactive";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import {
  getAttendanceInsights,
  getFinanceInsights,
  getLevelPerformance,
  getOperationsInsights,
  getStudentTrends,
  getTermTrends,
  type TermPoint,
  seesAcademics,
  seesFinance,
} from "@/server/insights/service";
import { formatCalendarDate } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Insights" };

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
const num = (v: number | null) => (v === null ? "—" : String(v));

/** A value with a thin bar out of 100, for comparing rows at a glance (the number is always shown). */
function Bar({ value, tone = "accent" }: { value: number | null; tone?: "accent" | "critical" }) {
  if (value === null) return <span className="text-ink-3">—</span>;
  return (
    <span className="flex items-center justify-end gap-2">
      <span className="tabular-nums">{value}</span>
      <span aria-hidden="true" className="hidden h-1.5 w-20 rounded-full bg-subtle sm:block">
        <span
          className={
            tone === "critical"
              ? "block h-1.5 rounded-full bg-critical"
              : "block h-1.5 rounded-full bg-series"
          }
          style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
        />
      </span>
    </span>
  );
}

/**
 * Insights: how the school is doing across terms (results, attendance, money, enrolment), the students to
 * follow up, and the work still outstanding. Descriptive only: counts and averages of the school's records.
 */
/** Terms from before the school had anyone on EduBridge say nothing. */
const fromFirstRecords = (terms: TermPoint[]) => {
  const first = terms.findIndex((t) => t.current || t.enrolled > 0 || (t.billedPesewas ?? 0) > 0);
  return first > 0 ? terms.slice(first) : terms;
};

export default async function InsightsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  if (!allowed(ctx, "insights.view")) notFound();
  const slug = ctx.tenant.slug;
  const academics = seesAcademics(ctx);
  const finance = seesFinance(ctx);
  const base = schoolPath(slug, "insights");
  const tabs = [
    { id: "terms", label: "Terms", href: base },
    ...(academics
      ? [
          { id: "results", label: "Results", href: `${base}?view=results` },
          { id: "attendance", label: "Attendance", href: `${base}?view=attendance` },
        ]
      : []),
    ...(finance ? [{ id: "money", label: "Money", href: `${base}?view=money` }] : []),
    ...(academics ? [{ id: "work", label: "Outstanding work", href: `${base}?view=work` }] : []),
  ];
  const view = tabs.find((t) => t.id === search.view)?.id ?? "terms";
  const [trends, students, levels, attendance, money, ops] = await Promise.all([
    view === "terms" ? getTermTrends(db(), ctx).then(fromFirstRecords) : [],
    view === "results" ? getStudentTrends(db(), ctx) : null,
    view === "results" ? getLevelPerformance(db(), ctx) : [],
    view === "attendance" ? getAttendanceInsights(db(), ctx) : null,
    view === "money" ? getFinanceInsights(db(), ctx) : null,
    view === "work" ? getOperationsInsights(db(), ctx) : null,
  ]);
  // This term at a glance: each share out of 100 the member may see and that has records behind it.
  const now = trends.find((t) => t.current);
  const rings: Ring[] = [];
  if (now && finance && now.collectionRate !== null)
    rings.push({
      label: "Fees collected",
      value: now.collectionRate,
      display: `${now.collectionRate}%`,
      detail: `${showMoney(now.collectedPesewas ?? 0)} of ${showMoney(now.billedPesewas ?? 0)} billed`,
      tone: "accent",
    });
  if (now && academics && now.attendanceRate !== null)
    rings.push({
      label: "Attendance",
      value: now.attendanceRate,
      display: `${now.attendanceRate}%`,
      detail: `Late on ${pct(now.latenessRate)} of marks`,
      tone: "positive",
    });
  if (now && academics && now.averageScore !== null)
    rings.push({
      label: "Average result",
      value: now.averageScore,
      display: `${now.averageScore}`,
      detail: `From ${now.publishedCards} report ${now.publishedCards === 1 ? "card" : "cards"}`,
      tone: "neutral",
    });
  const studentLink = (id: string, name: string) => (
    <Link href={schoolPath(slug, `students/${id}`) as Route} className="font-medium text-ink hover:underline">
      {name}
    </Link>
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Insights" />
      <Tabs label="Insights" tabs={tabs} current={view} />

      {now && rings.length > 0 && (
        <Section title="This term" description={now.label}>
          <ProgressRings label={`This term, ${now.label}`} rings={rings} />
        </Section>
      )}

      {view === "terms" && (
        <Section title="Term by term" description="Last six terms">
          {trends.length === 0 ? (
            <p className="text-base text-ink-2">No terms started yet.</p>
          ) : (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Term</TH>
                    <TH numeric>Students (new)</TH>
                    {academics && <TH numeric>Attendance</TH>}
                    {academics && <TH numeric>Average result</TH>}
                    {finance && <TH numeric>Billed</TH>}
                    {finance && <TH numeric>Collected</TH>}
                  </tr>
                </THead>
                <TBody>
                  {trends.map((t) => (
                    <TR key={t.termId}>
                      <TD className="whitespace-nowrap text-ink">
                        {t.label}
                        {t.current && <span className="block text-sm text-ink-3">Current term</span>}
                      </TD>
                      <TD numeric>
                        {t.enrolled} ({t.newStudents})
                      </TD>
                      {academics && (
                        <TD numeric>
                          {pct(t.attendanceRate)}
                          {t.latenessRate !== null && (
                            <span className="block text-sm text-ink-3">{t.latenessRate}% late</span>
                          )}
                        </TD>
                      )}
                      {academics && (
                        <TD numeric>
                          <Bar value={t.averageScore} />
                          {t.publishedCards > 0 && (
                            <span className="block text-sm text-ink-3">
                              {t.publishedCards} report {t.publishedCards === 1 ? "card" : "cards"}
                            </span>
                          )}
                        </TD>
                      )}
                      {finance && <TD numeric>{showMoney(t.billedPesewas ?? 0)}</TD>}
                      {finance && (
                        <TD numeric>
                          {showMoney(t.collectedPesewas ?? 0)}
                          {t.collectionRate !== null && (
                            <span className="block text-sm text-ink-3">{t.collectionRate}% of billed</span>
                          )}
                        </TD>
                      )}
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {students && (
        <Section
          title="Students to follow up"
          description="Averages down 10+ points since the last report card, or below 50."
          plain
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <Section level={3} title={`Falling results (${students.declining.length})`}>
              {students.declining.length === 0 ? (
                <p className="text-sm text-ink-3">None.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {students.declining.map((s) => (
                    <li key={s.studentId} className="flex justify-between gap-3 py-2 text-sm">
                      <span>
                        {studentLink(s.studentId, s.name)}
                        <span className="block text-ink-3">{s.className ?? "No class this term"}</span>
                      </span>
                      <span className="text-right tabular-nums">
                        {s.previous?.average} → {s.latest.average}
                        <span className="block text-critical">{s.change}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section level={3} title={`May need support (${students.support.length})`}>
              {students.support.length === 0 ? (
                <p className="text-sm text-ink-3">None.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line">
                  {students.support.map((s) => (
                    <li key={s.studentId} className="flex justify-between gap-3 py-2 text-sm">
                      <span>
                        {studentLink(s.studentId, s.name)}
                        <span className="block text-ink-3">{s.latest.term}</span>
                      </span>
                      <span className="tabular-nums">{s.latest.average}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </Section>
      )}

      {levels.length > 0 && (
        <Section title="Results by level" description="Averages over the last three terms." plain>
          <div className="grid gap-6 2xl:grid-cols-2">
            {levels.map((level) => (
              <TableFrame key={level.levelId}>
                <Table>
                  <caption className="px-5 pt-3 text-left text-base font-semibold text-ink">
                    {level.levelName}
                  </caption>
                  <THead>
                    <tr>
                      <TH>Subject</TH>
                      {level.terms.map((t) => (
                        <TH key={t.termId} numeric>
                          {t.label}
                        </TH>
                      ))}
                    </tr>
                  </THead>
                  <TBody>
                    <TR>
                      <TD className="font-medium text-ink">Overall</TD>
                      {level.terms.map((t) => (
                        <TD key={t.termId} numeric>
                          <Bar value={t.average} />
                        </TD>
                      ))}
                    </TR>
                    {level.subjects.map((s) => (
                      <TR key={s.name}>
                        <TD>{s.name}</TD>
                        {s.averages.map((a, i) => (
                          <TD key={i} numeric>
                            {num(a)}
                          </TD>
                        ))}
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableFrame>
            ))}
          </div>
        </Section>
      )}

      {attendance && !attendance.term && (
        <EmptyState title="No current term" description="Choose the current term in Settings, Calendar." />
      )}
      {attendance?.term && (
        <Section title="Attendance" description={`${attendance.term.label}. Late counts as attending.`} plain>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Section level={3} title="By class">
              <TableFrame>
                <Table>
                  <THead>
                    <tr>
                      <TH>Class</TH>
                      <TH numeric>Absent</TH>
                      <TH numeric>Late</TH>
                      <TH numeric>Absence rate</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {attendance.byClass.map((c) => (
                      <TR key={c.classId}>
                        <TD className="text-ink">{c.className}</TD>
                        <TD numeric>{c.absent}</TD>
                        <TD numeric>{c.late}</TD>
                        <TD numeric>
                          <Bar value={c.absenceRate} tone="critical" />
                        </TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableFrame>
            </Section>
            <div className="space-y-6">
              <Section
                level={3}
                title={`Often absent (${attendance.chronic.length})`}
                description="Absent on 10% or more of registers."
              >
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {attendance.chronic.map((s) => (
                    <li key={s.studentId} className="flex justify-between gap-3 py-2">
                      <span>
                        {studentLink(s.studentId, s.name)} <span className="text-ink-3">{s.className}</span>
                      </span>
                      <span className="tabular-nums">
                        {s.absent} of {s.marked}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
              <Section
                level={3}
                title={`Often late (${attendance.lateness.length})`}
                description="Late 3+ times in 30 days."
              >
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {attendance.lateness.map((s) => (
                    <li key={s.studentId} className="flex justify-between gap-3 py-2">
                      <span>
                        {studentLink(s.studentId, s.name)} <span className="text-ink-3">{s.className}</span>
                      </span>
                      <span className="tabular-nums">{s.late} times</span>
                    </li>
                  ))}
                </ul>
              </Section>
            </div>
          </div>
        </Section>
      )}

      {money && (
        <Section title="Money" description={money.term ? `${money.term.label}, by level` : undefined}>
          <Figures
            items={[
              {
                label: "Overdue on payment plans",
                value: showMoney(money.planDue.overduePesewas),
                href: schoolPath(slug, "fees/owing"),
              },
              { label: "Instalments due in 30 days", value: showMoney(money.planDue.next30Pesewas) },
              { label: "Due in 31 to 60 days", value: showMoney(money.planDue.next60Pesewas) },
              {
                label: "Due in 61 to 90 days",
                value: showMoney(money.planDue.next90Pesewas),
                note: `${money.planDue.plans} active plans`,
              },
            ]}
          />
          {money.byLevel.length > 0 && (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Level</TH>
                    <TH numeric className="hidden sm:table-cell">
                      Students
                    </TH>
                    <TH numeric className="hidden sm:table-cell">
                      Billed
                    </TH>
                    <TH numeric>Collected</TH>
                    <TH numeric>Owed today</TH>
                  </tr>
                </THead>
                <TBody>
                  {money.byLevel.map((l) => (
                    <TR key={l.levelName}>
                      <TD className="text-ink">{l.levelName}</TD>
                      <TD numeric className="hidden sm:table-cell">
                        {l.students}
                      </TD>
                      <TD numeric className="hidden sm:table-cell">
                        {showMoney(l.billedPesewas)}
                      </TD>
                      <TD numeric>
                        {showMoney(l.collectedPesewas)}
                        <span className="block text-sm whitespace-nowrap text-ink-3 sm:hidden">
                          of {showMoney(l.billedPesewas)}
                        </span>
                      </TD>
                      <TD numeric>{showMoney(l.owedPesewas)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {ops && (
        <Section
          title="Outstanding work"
          description="Registers of the last two weeks and this term's score sheets."
          plain
        >
          <div className="grid gap-6 lg:grid-cols-2">
            <Section level={3} title={`Registers not taken (${ops.missingRegisters.length} classes)`}>
              {ops.missingRegisters.length === 0 ? (
                <p className="text-sm text-ink-3">All registers taken.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {ops.missingRegisters.map((c) => (
                    <li key={c.classId} className="py-2">
                      <span className="font-medium text-ink">{c.className}</span>{" "}
                      <span className="text-ink-3">{c.teacher ?? "No class teacher"}</span>
                      <span className="block text-ink-2">
                        {c.days.length} {c.days.length === 1 ? "day" : "days"}:{" "}
                        {c.days
                          .slice(-5)
                          .map((d) => formatCalendarDate(d))
                          .join(", ")}
                        {c.days.length > 5 ? "…" : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
            <Section level={3} title={`Marks not complete (${ops.marksOutstanding.length} classes)`}>
              {ops.marksOutstanding.length === 0 ? (
                <p className="text-sm text-ink-3">All score sheets complete.</p>
              ) : (
                <ul className="divide-y divide-line border-y border-line text-sm">
                  {ops.marksOutstanding.map((c) => (
                    <li key={c.classId} className="flex justify-between gap-3 py-2">
                      <span>
                        <span className="font-medium text-ink">{c.className}</span>{" "}
                        <span className="text-ink-3">{c.teacher ?? "No class teacher"}</span>
                      </span>
                      <span className="tabular-nums">
                        {c.completeSheets} of {c.subjects} subjects
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          </div>
        </Section>
      )}
    </div>
  );
}

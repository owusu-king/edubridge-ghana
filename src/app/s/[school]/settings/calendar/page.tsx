import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarDays } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TGroupRow, TH, THead, TR } from "@/components/ui/table";
import { listAcademicYears, suggestedYear } from "@/server/academics/calendar";
import { listHolidays } from "@/server/academics/holidays";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { isWeekend } from "@/lib/attendance";
import { formatCalendarDate } from "@/lib/format";
import { countryName } from "@/lib/format";
import { suggestedHolidays } from "@/lib/holidays";
import { requireTenant } from "@/web/auth";
import {
  addHolidayAction,
  addSuggestedHolidaysAction,
  createYearAction,
  makeCurrentAction,
  removeHolidayAction,
  updateTermAction,
} from "./actions";
import { AddHolidayDialog, RemoveHolidayButton, SuggestHolidaysDialog } from "./holiday-controls";
import { AddYearDialog, TermActions } from "./calendar-controls";
import { schoolPath } from "@/lib/routes";

export const metadata: Metadata = { title: "Settings · Calendar" };

export default async function CalendarPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "academics.manage")) notFound();
  const [years, holidays] = await Promise.all([listAcademicYears(db(), ctx), listHolidays(db(), ctx)]);
  const slug = ctx.tenant.slug;
  const hasCurrent = years.some((y) => y.terms.some((t) => t.isCurrent));
  const add = (
    <AddYearDialog action={createYearAction.bind(null, slug)} suggestedName={suggestedYear().name} />
  );

  const covered = (date: string) => holidays.some((h) => h.startsOn <= date && h.endsOn >= date);
  const range = (h: { startsOn: string; endsOn: string }) =>
    h.startsOn === h.endsOn
      ? formatCalendarDate(h.startsOn)
      : `${formatCalendarDate(h.startsOn)} – ${formatCalendarDate(h.endsOn)}`;

  const base = schoolPath(slug, "settings/calendar");
  if (years.length === 0)
    return (
      <EmptyState
        icon={<CalendarDays />}
        title="No academic years yet"
        description="Add your school year and terms."
        action={add}
      />
    );
  const view = search.view === "holidays" ? "holidays" : "terms";
  const views = (
    <Views
      label="Calendar"
      current={view}
      views={[
        { id: "terms", label: "Terms", href: base },
        { id: "holidays", label: "Holidays", href: `${base}?view=holidays`, count: holidays.length },
      ]}
    />
  );

  if (view === "terms")
    return (
      <div className="space-y-6">
        <PageBar actions={add}>{views}</PageBar>
        {!hasCurrent && <Alert tone="info">Choose the current term.</Alert>}
        {/* One table for every year, so the term columns line up all the way down. */}
        <TableFrame>
          <Table>
            <caption className="sr-only">Academic years and their terms</caption>
            <THead>
              <tr>
                <TH>Term</TH>
                <TH className="hidden sm:table-cell">Starts</TH>
                <TH className="hidden sm:table-cell">Ends</TH>
                <TH className="hidden sm:table-cell">Status</TH>
                <TH>
                  <span className="sr-only">Actions</span>
                </TH>
              </tr>
            </THead>
            {years.map((year) => (
              <TBody key={year.id}>
                <TGroupRow>
                  <TD colSpan={5}>
                    <span className="font-medium text-ink">{year.name}</span>
                    <span className="ml-2 text-sm text-ink-3">
                      {formatCalendarDate(year.startsOn)} – {formatCalendarDate(year.endsOn)}
                    </span>
                  </TD>
                </TGroupRow>
                {year.terms.map((term) => (
                  <TR key={term.id}>
                    <TD className="text-ink sm:pl-10!">
                      {term.name}
                      <span className="block text-sm whitespace-nowrap text-ink-3 sm:hidden">
                        {formatCalendarDate(term.startsOn)} – {formatCalendarDate(term.endsOn)}
                      </span>
                      {term.isCurrent && (
                        <span className="text-sm sm:hidden">
                          <StatusText tone="positive">Current</StatusText>
                        </span>
                      )}
                    </TD>
                    <TD className="hidden whitespace-nowrap tabular-nums sm:table-cell">
                      {formatCalendarDate(term.startsOn)}
                    </TD>
                    <TD className="hidden whitespace-nowrap tabular-nums sm:table-cell">
                      {formatCalendarDate(term.endsOn)}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {term.isCurrent ? <StatusText tone="positive">Current</StatusText> : null}
                    </TD>
                    <TD className="w-px py-1.5 text-right">
                      <TermActions
                        term={term}
                        update={updateTermAction.bind(null, slug, term.id)}
                        makeCurrent={makeCurrentAction.bind(null, slug, term.id)}
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            ))}
          </Table>
        </TableFrame>
        <p className="text-sm text-ink-3">Fees, attendance and reports follow the current term.</p>
      </div>
    );

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          <>
            <RowActionMenu
              label="Public holidays"
              text="Public holidays"
              items={years.slice(0, 2).map((y) => ({
                label: y.name,
                dialog: (
                  <SuggestHolidaysDialog
                    countryName={countryName(ctx.tenant.countryCode)}
                    ghana={ctx.tenant.countryCode === "GH"}
                    yearName={y.name}
                    action={addSuggestedHolidaysAction.bind(null, slug)}
                    suggestions={suggestedHolidays(ctx.tenant.countryCode, y.startsOn, y.endsOn).map((h) => ({
                      ...h,
                      label: formatCalendarDate(h.date),
                      weekend: isWeekend(h.date),
                      added: covered(h.date),
                    }))}
                  />
                ),
              }))}
            />
            <AddHolidayDialog action={addHolidayAction.bind(null, slug)} />
          </>
        }
      >
        {views}
      </PageBar>
      {holidays.length === 0 ? (
        <EmptyState
          icon={<CalendarDays />}
          title="No holidays yet"
          description="Days the school is closed: no registers, and not counted in attendance."
        />
      ) : (
        <>
          <TableFrame>
            <Table>
              <caption className="sr-only">School holidays</caption>
              <THead>
                <tr>
                  <TH>Holiday</TH>
                  <TH>Dates</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {holidays.map((h) => (
                  <TR key={h.id}>
                    <TD className="font-medium text-ink">{h.name}</TD>
                    <TD className="whitespace-nowrap">{range(h)}</TD>
                    <TD className="w-px py-1.5 text-right">
                      <RowActionMenu
                        label={`More actions for ${h.name}`}
                        items={[
                          {
                            label: "Remove",
                            danger: true,
                            dialog: (
                              <RemoveHolidayButton
                                name={h.name}
                                action={removeHolidayAction.bind(null, slug, h.id)}
                              />
                            ),
                          },
                        ]}
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
          <p className="text-sm text-ink-3">
            No registers on these days; they are not counted in attendance.
          </p>
        </>
      )}
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import { FilterDate, FilterForm } from "@/components/ui/filters";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getStaffDay } from "@/server/staff/attendance";
import { todayIn } from "@/lib/format";
import { isWeekend } from "@/lib/attendance";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { saveStaffDayAction } from "../actions";
import { StaffAttendanceSheet } from "../staff-controls";

export const metadata: Metadata = { title: "Staff attendance" };

/** Staff attendance for a day (HR-04): changes apply only from the mark shown, so nobody overwrites anyone. */
export default async function StaffAttendancePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ date?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "staff.attendance")) notFound();
  const today = todayIn(ctx.tenant.timezone);
  const date =
    search.date && /^\d{4}-\d{2}-\d{2}$/.test(search.date) && search.date <= today ? search.date : today;
  const day = await getStaffDay(db(), ctx, date);
  const slug = ctx.tenant.slug;

  return (
    <div className="space-y-6">
      <PageBar>
        <FilterForm action={schoolPath(slug, "staff/attendance")} label="Choose a day">
          <FilterDate name="date" label="Day" value={date} max={today} />
        </FilterForm>
        <p className="text-sm text-ink-3">
          {day.holiday
            ? `School holiday: ${day.holiday}`
            : isWeekend(date)
              ? "Weekend"
              : "Approved leave cannot be changed here."}
        </p>
      </PageBar>
      {day.rows.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck />}
          title="No staff on this day"
          description="Staff appear from their start date to their last day."
        />
      ) : (
        <StaffAttendanceSheet
          key={date}
          date={date}
          rows={day.rows}
          save={saveStaffDayAction.bind(null, slug)}
        />
      )}
    </div>
  );
}

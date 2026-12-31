import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingRow, SettingRows } from "@/components/ui/layout";
import { getAbsenceAlertSettings } from "@/server/attendance/alerts";
import { allowed } from "@/server/authz/permissions";
import { getSchoolBilling } from "@/server/billing/subscriptions";
import { db } from "@/server/db/client";
import { moneyFormatter } from "@/lib/money";
import { requireTenant } from "@/web/auth";
import { ChoiceForm } from "@/components/ui/action-forms";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import { saveAlertSettingsAction, saveLessonAttendanceAction } from "./actions";
import { AbsenceAlertsForm } from "./alerts-form";

export const metadata: Metadata = { title: "Settings · Attendance" };

export default async function AttendanceSettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  if (!allowed(ctx, "attendance.manage")) notFound();
  const [settings, billing, prefs] = await Promise.all([
    getAbsenceAlertSettings(db(), ctx),
    allowed(ctx, "plan.view") ? getSchoolBilling(db(), ctx) : null,
    getSchoolPreferences(db(), ctx),
  ]);
  const price = billing?.plan.smsPricePesewas;

  return (
    <SettingRows>
      <SettingRow title="Lesson registers" description="The class register stays the attendance record.">
        <ChoiceForm
          action={saveLessonAttendanceAction.bind(null, ctx.tenant.slug)}
          name="lessonAttendance"
          label="Lesson registers"
          value={prefs.lessonAttendance ? "on" : "off"}
          options={[
            { value: "off", label: "Daily class registers only" },
            {
              value: "on",
              label: "Also in every timetabled lesson",
              description:
                "Taken by each lesson's teacher. Staff see who was at school but missed a lesson. No SMS.",
            },
          ]}
        />
      </SettingRow>
      <SettingRow
        title="Absence SMS"
        description={
          ctx.tenant.isDemo
            ? "Demo school: alerts are never sent."
            : "Nothing is sent until you turn this on."
        }
      >
        <AbsenceAlertsForm
          action={saveAlertSettingsAction.bind(null, ctx.tenant.slug)}
          defaults={settings}
          schoolName={ctx.tenant.name}
          smsPrice={price !== null && price !== undefined ? showMoney(price) : null}
        />
      </SettingRow>
    </SettingRows>
  );
}

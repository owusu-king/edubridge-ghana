import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Facts, SettingRow, SettingRows } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { SUPPORTED_TIMEZONES } from "@/server/tenancy/service";
import { countryName } from "@/lib/format";
import { requireTenant } from "@/web/auth";
import { db } from "@/server/db/client";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import { saveOverviewPreferencesAction, saveSchoolContactsAction, saveSchoolProfile } from "./actions";
import { OverviewPreferencesForm, SchoolContactsForm } from "./preference-forms";
import { ActionButton, UploadForm } from "@/components/ui/action-forms";
import {
  removeLogoAction,
  saveAdmissionFormatAction,
  saveBrandColorAction,
  saveNameLeadAction,
  uploadLogoAction,
} from "./identity-actions";
import { AdmissionFormatForm, BrandColorForm, NameLeadForm } from "./identity-forms";
import { formatPhone } from "@/lib/phone";
import { ProfileForm } from "./profile-form";
import { schoolPath } from "@/lib/routes";

export const metadata: Metadata = { title: "Settings · Profile" };

export default async function SettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "school.settings.manage")) notFound();
  const preferences = await getSchoolPreferences(db(), ctx);

  const { slug } = ctx.tenant;

  return (
    <SettingRows>
      <SettingRow title="School profile">
        <ProfileForm
          action={saveSchoolProfile.bind(null, slug)}
          defaults={{ name: ctx.tenant.name, timezone: ctx.tenant.timezone }}
          timezones={SUPPORTED_TIMEZONES}
        />
      </SettingRow>
      <SettingRow title="Fixed at setup">
        <Facts
          items={[
            { term: "Address", detail: <span className="font-mono">{schoolPath(slug)}</span> },
            { term: "Country", detail: countryName(ctx.tenant.countryCode) },
            { term: "Currency", detail: ctx.tenant.currencyCode },
          ]}
        />
      </SettingRow>
      <SettingRow title="Contact details" description="Shown to families in the parent view.">
        <SchoolContactsForm
          action={saveSchoolContactsAction.bind(null, slug)}
          defaults={{
            contactPhone: preferences.contactPhone ? formatPhone(preferences.contactPhone) : "",
            contactWhatsapp: preferences.contactWhatsapp ? formatPhone(preferences.contactWhatsapp) : "",
            contactEmail: preferences.contactEmail ?? "",
            officeHours: preferences.officeHours ?? "",
          }}
        />
      </SettingRow>
      <SettingRow title="Logo" help="In EduBridge, the parent view, receipts and statements.">
        <div className="flex flex-wrap items-start gap-5">
          {preferences.logoFileId ? (
            // eslint-disable-next-line @next/next/no-img-element -- the school's own logo
            <img
              src={`/logo/${slug}?v=${preferences.logoFileId}`}
              alt="School logo"
              className="size-20 rounded-lg border border-line bg-surface object-contain p-1 shadow-card"
            />
          ) : (
            <div className="flex size-20 items-center justify-center rounded-lg border border-dashed border-line-strong text-sm text-ink-3">
              No logo
            </div>
          )}
          <div className="min-w-0 grow basis-64 space-y-2">
            <UploadForm
              action={uploadLogoAction.bind(null, slug)}
              label={preferences.logoFileId ? "Replace the logo" : "Add a logo (PNG, JPEG or WebP, 300 KB)"}
              accept="image/png,image/jpeg,image/webp"
              submitLabel="Upload"
            />
            {preferences.logoFileId && (
              <ActionButton
                action={removeLogoAction.bind(null, slug)}
                variant="danger-outline"
                label="Remove logo"
              />
            )}
          </div>
        </div>
      </SettingRow>
      <SettingRow title="Name" description="At the top of the sidebar.">
        {/* A renamed school starts again from its new name. */}
        <NameLeadForm
          key={ctx.tenant.name}
          action={saveNameLeadAction.bind(null, slug)}
          name={ctx.tenant.name}
          lead={preferences.nameLead}
        />
      </SettingRow>
      <SettingRow title="Colour">
        <BrandColorForm action={saveBrandColorAction.bind(null, slug)} color={preferences.brandColor} />
      </SettingRow>
      <SettingRow title="Admission numbers" description="For new students.">
        <AdmissionFormatForm
          action={saveAdmissionFormatAction.bind(null, slug)}
          prefix={preferences.admissionPrefix ?? ""}
          digits={preferences.admissionDigits}
        />
      </SettingRow>
      <SettingRow title="Home figures">
        <OverviewPreferencesForm
          action={saveOverviewPreferencesAction.bind(null, slug)}
          defaults={preferences}
        />
      </SettingRow>
    </SettingRows>
  );
}

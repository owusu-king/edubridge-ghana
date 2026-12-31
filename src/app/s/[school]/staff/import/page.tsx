import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ImportWizard } from "@/components/imports/import-wizard";
import { PageHeader } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { STAFF_FIELDS } from "@/server/imports/staff";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { checkStaffAction, importStaffAction, uploadStaffAction } from "./actions";

export const metadata: Metadata = { title: "Import staff" };

/** Bringing a school's staff list in from a spreadsheet (2026-11-19): staff records, not accounts. */
export default async function ImportStaffPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "staff.manage") || ctx.campusIds !== null) notFound();
  const slug = ctx.tenant.slug;
  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "staff"), label: "Staff" }}
        title="Import staff"
        description="Adds staff records only. Invite people who sign in from Members."
      />
      <ImportWizard
        fields={STAFF_FIELDS.map(({ key, label, required }) => ({ key, label, required }))}
        noun={{ one: "staff member", many: "staff members" }}
        tips={[
          "One person per row, under a heading row. Only first name and surname are required.",
          "Include support staff such as cooks, drivers and security.",
          "Old staff numbers are kept; others get the next number.",
          "New positions and departments are shown before importing.",
          "Dates as day/month/year. No start date means today.",
        ]}
        templateHref="/templates/staff-import.csv"
        done={{ href: schoolPath(slug, "staff"), label: "View staff" }}
        upload={uploadStaffAction.bind(null, slug)}
        check={checkStaffAction.bind(null, slug)}
        runImport={importStaffAction.bind(null, slug)}
      />
    </div>
  );
}

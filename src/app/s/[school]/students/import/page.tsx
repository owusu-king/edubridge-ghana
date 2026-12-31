import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { IMPORT_FIELDS } from "@/server/imports/students";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { checkAction, importAction, uploadAction } from "./actions";
import { ImportWizard } from "@/components/imports/import-wizard";

export const metadata: Metadata = { title: "Import students" };

export default async function ImportPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "students.manage")) notFound();
  const slug = ctx.tenant.slug;
  return (
    <div className="space-y-6">
      <PageHeader title="Import students" back={{ href: schoolPath(slug, "students"), label: "Students" }} />
      <ImportWizard
        fields={IMPORT_FIELDS.map(({ key, label, required }) => ({ key, label, required }))}
        noun={{ one: "student", many: "students" }}
        tips={[
          "One student per row, under a heading row.",
          "First name, surname and sex (F or M) are required.",
          "Class names must match your Classes page.",
          "Dates as day/month/year, such as 14/03/2018.",
          "Children with the same guardian phone are linked.",
        ]}
        templateHref="/templates/students-import.csv"
        done={{ href: schoolPath(slug, "students"), label: "View students" }}
        upload={uploadAction.bind(null, slug)}
        check={checkAction.bind(null, slug)}
        runImport={importAction.bind(null, slug)}
      />
    </div>
  );
}

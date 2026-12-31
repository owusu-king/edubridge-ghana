import type { Metadata, Route } from "next";
import { notFound } from "next/navigation";
import { Download } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonStyles } from "@/components/ui/button";
import { Section } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { DATASETS, type Dataset } from "@/server/export/datasets";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Settings · Data export" };

export default async function DataExportPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const available = (Object.keys(DATASETS) as Dataset[]).filter((d) => allowed(ctx, DATASETS[d].permission));
  if (available.length === 0) notFound();
  const slug = ctx.tenant.slug;

  return (
    <Section
      title="Data export"
      description="CSV files for Excel or Google Sheets, covering the whole school and every term. Downloads are recorded."
    >
      {ctx.campusIds !== null ? (
        <Alert tone="info">Exports need access to every campus. Ask a colleague who has it.</Alert>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {available.map((dataset) => (
            <li key={dataset} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0 sm:grid sm:grow sm:grid-cols-[13rem_minmax(0,1fr)] sm:items-baseline sm:gap-4">
                <h3 className="text-base font-medium text-ink">{DATASETS[dataset].name}</h3>
                <p className="text-sm text-ink-3">{DATASETS[dataset].description}</p>
              </div>
              {/* A plain link: the browser downloads the file. */}
              <a
                href={schoolPath(slug, `settings/export/${dataset}`) as Route}
                download
                aria-label={`Download ${DATASETS[dataset].name} as CSV`}
                className={buttonStyles("ghost", "sm")}
              >
                <Download aria-hidden="true" />
                CSV
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-ink-3">
        Amounts are plain numbers in the school&apos;s currency; dates are year-month-day. Files hold personal
        information about students and families: store and share them with care.
      </p>
    </Section>
  );
}

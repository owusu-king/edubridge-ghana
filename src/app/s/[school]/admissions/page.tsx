import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { UserPlus } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSearch } from "@/components/ui/filters";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { ListCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { admissionOptions, listApplications } from "@/server/admissions/service";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import {
  APPLICATION_SOURCE_LABELS,
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUSES,
  OPEN_APPLICATION_STATUSES,
  type ApplicationStatus,
} from "@/lib/admissions";
import { formatDateTime } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { createApplicationAction } from "./actions";
import { NewApplicationDialog } from "./admission-controls";

export const metadata: Metadata = { title: "Admissions" };

const TONE: Record<ApplicationStatus, "neutral" | "caution" | "positive" | "critical"> = {
  inquiry: "neutral",
  applied: "neutral",
  assessment: "caution",
  offered: "caution",
  enrolled: "positive",
  declined: "critical",
  withdrawn: "neutral",
};

/** The pipeline (ADM-03): open applications by default, then each stage. */
export default async function AdmissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ status?: string; q?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "admissions.view")) notFound();
  const slug = ctx.tenant.slug;
  const status =
    search.status && (APPLICATION_STATUSES as readonly string[]).includes(search.status)
      ? search.status
      : "open";
  const [list, options] = await Promise.all([
    listApplications(db(), ctx, { status, q: search.q }),
    admissionOptions(db(), ctx),
  ]);
  const base = schoolPath(slug, "admissions");
  const open = OPEN_APPLICATION_STATUSES.reduce((n, s) => n + list.counts[s], 0);
  const stages = [
    { id: "open", label: "Open", href: base, count: open },
    ...APPLICATION_STATUSES.map((s) => ({
      id: s,
      label: APPLICATION_STATUS_LABELS[s].split(" by ")[0]!,
      href: `${base}?status=${s}`,
      count: list.counts[s],
    })),
  ];
  const canManage = allowed(ctx, "admissions.manage");

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          canManage && (
            <NewApplicationDialog
              action={createApplicationAction.bind(null, slug)}
              levels={options.levels}
              terms={options.terms}
            />
          )
        }
      >
        <Views label="Stages" views={stages} current={status} />
      </PageBar>

      <ListCard
        toolbar={
          <FilterForm action={base} label="Find an application">
            <input type="hidden" name="status" value={status} />
            <FilterSearch
              label="Search by name, phone or reference"
              placeholder="Name, phone or reference"
              value={search.q}
            />
            {search.q && (
              <Link href={`${base}?status=${status}` as Route} className={buttonStyles("ghost")}>
                Clear
              </Link>
            )}
          </FilterForm>
        }
      >
        {list.rows.length === 0 ? (
          <EmptyState
            plain
            icon={<UserPlus />}
            title={search.q ? "No matching applications" : "No applications here"}
            description={
              search.q
                ? "Try another name or reference."
                : status === "open"
                  ? "Add an applicant, or take applications online in Settings."
                  : "Applications at this stage appear here."
            }
          />
        ) : (
          <Table>
            <caption className="sr-only">Applications</caption>
            <THead>
              <tr>
                <TH>Child</TH>
                <TH>Stage</TH>
                <TH className="hidden md:table-cell">Parent</TH>
                <TH className="hidden lg:table-cell">Source</TH>
                <TH className="hidden sm:table-cell">Updated</TH>
              </tr>
            </THead>
            <TBody>
              {list.rows.map((r) => (
                <TR key={r.id}>
                  <TD>
                    <Link
                      href={`${base}/${r.id}` as Route}
                      className="font-medium text-ink hover:text-accent hover:underline"
                    >
                      {r.childName}
                    </Link>
                    <span className="block text-sm text-ink-3">
                      {r.reference} · {r.levelName}
                      {r.entryTermName ? `, ${r.entryTermName}` : ""}
                    </span>
                  </TD>
                  <TD>
                    <StatusText tone={TONE[r.status]}>{APPLICATION_STATUS_LABELS[r.status]}</StatusText>
                    {r.status === "assessment" && r.assessmentAt && (
                      <span className="block text-sm text-ink-3">
                        {formatDateTime(r.assessmentAt, ctx.tenant.timezone)}
                      </span>
                    )}
                  </TD>
                  <TD className="hidden md:table-cell">
                    {r.guardianName ?? "—"}
                    {r.guardianPhone && (
                      <span className="block text-sm text-ink-3">{formatPhone(r.guardianPhone)}</span>
                    )}
                  </TD>
                  <TD className="hidden lg:table-cell">{APPLICATION_SOURCE_LABELS[r.source]}</TD>
                  <TD className="hidden text-sm text-ink-2 sm:table-cell">
                    {formatDateTime(r.updatedAt, ctx.tenant.timezone)}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </ListCard>
    </div>
  );
}

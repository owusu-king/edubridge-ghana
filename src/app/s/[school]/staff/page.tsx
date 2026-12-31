import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { IdCard } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSearch } from "@/components/ui/filters";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { ListCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { listStaff, listStaffLists } from "@/server/staff/records";
import { todayIn } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { EMPLOYMENT_TYPE_LABELS } from "@/lib/staff";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { createStaffAction } from "./actions";
import { AddStaffDialog } from "./staff-controls";

export const metadata: Metadata = { title: "Staff" };

export default async function StaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Pages render alongside the layout, so each checks access itself too.
  if (!allowed(ctx, "staff.view")) notFound();
  const status = search.status === "left" || search.status === "all" ? search.status : "active";
  const canManage = allowed(ctx, "staff.manage");
  const [people, lists, campuses] = await Promise.all([
    listStaff(db(), ctx, { status, q: search.q }),
    listStaffLists(db(), ctx),
    listCampuses(db(), ctx),
  ]);
  const slug = ctx.tenant.slug;
  const options = {
    departments: lists.departments.filter((d) => !d.archived).map((d) => ({ value: d.id, label: d.name })),
    positions: lists.positions.filter((p) => !p.archived).map((p) => ({ value: p.id, label: p.name })),
    campuses: campuses
      .filter((c) => c.status === "active" && (ctx.campusIds === null || ctx.campusIds.includes(c.id)))
      .map((c) => ({ value: c.id, label: c.name })),
  };
  const base = schoolPath(slug, "staff");
  const statusHref = (id: string) => (id === "active" ? base : `${base}?status=${id}`);

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          canManage && (
            <>
              {ctx.campusIds === null && (
                <Link href={schoolPath(slug, "staff/import")} className={buttonStyles("secondary")}>
                  Import
                </Link>
              )}
              <AddStaffDialog
                action={createStaffAction.bind(null, slug)}
                options={options}
                today={todayIn(ctx.tenant.timezone)}
              />
            </>
          )
        }
      >
        <Views
          label="Staff shown"
          current={status}
          views={[
            { id: "active", label: "Working here", href: statusHref("active") },
            { id: "left", label: "Left", href: statusHref("left") },
            { id: "all", label: "Everyone", href: statusHref("all") },
          ]}
        />
      </PageBar>

      <ListCard
        toolbar={
          <FilterForm action={base} label="Find staff">
            {status !== "active" && <input type="hidden" name="status" value={status} />}
            <FilterSearch label="Name or staff number" placeholder="Name or staff number" value={search.q} />
            {search.q && (
              <Link href={statusHref(status) as Route} className={buttonStyles("ghost")}>
                Clear
              </Link>
            )}
          </FilterForm>
        }
      >
        {people.length === 0 ? (
          <EmptyState
            plain
            icon={<IdCard />}
            title={
              search.q ? "No one matches" : status === "left" ? "No one has left" : "No staff records yet"
            }
            description={
              search.q
                ? "Try another name or number."
                : status === "left"
                  ? "People who leave are listed here."
                  : "Add everyone who works at the school, with or without an account."
            }
          />
        ) : (
          <Table>
            <caption className="sr-only">Staff of {ctx.tenant.name}</caption>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH className="hidden sm:table-cell">Position</TH>
                <TH className="hidden md:table-cell">Employment</TH>
                <TH className="hidden lg:table-cell">Phone</TH>
                {status === "all" && <TH>Status</TH>}
              </tr>
            </THead>
            <TBody>
              {people.map((p) => (
                <TR key={p.id} className="relative">
                  <TD>
                    <Link
                      href={`${base}/${p.id}` as Route}
                      className="font-medium text-ink after:absolute after:inset-0 hover:underline"
                    >
                      {p.name}
                    </Link>
                    <span className="block text-sm text-ink-3">
                      {p.staffNumber}
                      {p.department ? ` · ${p.department}` : ""}
                      {p.campus && campuses.length > 1 ? ` · ${p.campus}` : ""}
                    </span>
                    {p.position && <span className="block text-sm text-ink-3 sm:hidden">{p.position}</span>}
                  </TD>
                  <TD className="hidden sm:table-cell">
                    {p.position ?? <span className="text-ink-3">Not set</span>}
                  </TD>
                  <TD className="hidden md:table-cell">{EMPLOYMENT_TYPE_LABELS[p.employmentType]}</TD>
                  <TD className="hidden tabular-nums lg:table-cell">{p.phone ? formatPhone(p.phone) : ""}</TD>
                  {status === "all" && (
                    <TD>
                      {p.status === "active" ? (
                        <StatusText tone="positive">Working here</StatusText>
                      ) : (
                        <StatusText tone="neutral">Left</StatusText>
                      )}
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </ListCard>
    </div>
  );
}

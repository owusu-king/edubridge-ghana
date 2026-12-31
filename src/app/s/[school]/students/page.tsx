import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSearch, FilterSelect } from "@/components/ui/filters";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/layout";
import { MoreMenu } from "@/components/ui/more-menu";
import { PageNav } from "@/components/ui/page-nav";
import { ListCard, Table, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listClassOptions, listStudents, PAGE_SIZE } from "@/server/students/service";
import { initials } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { registerStudentAction } from "./actions";
import { AddStudentDialog } from "./student-forms";
import { DeviceRegistrations, RegistrationQueueProvider } from "./registration-queue";
import { syncOperationsAction } from "../sync-actions";

export const metadata: Metadata = { title: "Students" };

type Search = { q?: string; class?: string; status?: string; page?: string };

export default async function StudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "students.view")) notFound();
  const status = search.status === "withdrawn" || search.status === "graduated" ? search.status : "active";
  const [result, classOptions] = await Promise.all([
    listStudents(db(), ctx, { q: search.q, classId: search.class, status, page: Number(search.page) || 1 }),
    listClassOptions(db(), ctx),
  ]);
  const slug = ctx.tenant.slug;
  const canManage = allowed(ctx, "students.manage");
  const viewAll = allowed(ctx, "students.view_all");
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const filtered = Boolean(search.q || search.class || status !== "active");
  const pageHref = (page: number) => {
    const qs = new URLSearchParams({
      ...(search.q ? { q: search.q } : {}),
      ...(search.class ? { class: search.class } : {}),
      ...(status !== "active" ? { status } : {}),
      page: String(page),
    });
    return `${schoolPath(slug, "students")}?${qs}` as Route;
  };

  const content = (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        description={
          viewAll
            ? `${result.total} ${status} ${result.total === 1 ? "student" : "students"}${result.termName ? ` · Classes for ${result.termName}` : ""}`
            : ""
        }
        actions={
          canManage && (
            <>
              <MoreMenu
                items={[
                  { label: "Import", href: schoolPath(slug, "students/import") },
                  ...(allowed(ctx, "cards.manage")
                    ? [{ label: "ID cards", href: schoolPath(slug, "students/cards") }]
                    : []),
                  ...(allowed(ctx, "transfers.manage")
                    ? [{ label: "Transfers", href: schoolPath(slug, "students/transfers") }]
                    : []),
                ]}
              />
              <AddStudentDialog
                action={registerStudentAction.bind(null, slug)}
                classes={classOptions.map((c) => ({ id: c.id, name: c.name }))}
                defaultClassId={classOptions.some((c) => c.id === search.class) ? search.class : undefined}
              />
            </>
          )
        }
      />
      {canManage && <DeviceRegistrations />}

      <ListCard
        toolbar={
          <FilterForm action={schoolPath(slug, "students")} label="Find students">
            <FilterSearch
              label="Search by name or admission number"
              placeholder="Name, admission no. or phone"
              value={search.q}
            />
            <FilterSelect name="class" label="Class" value={search.class ?? ""}>
              <option value="">All classes</option>
              {viewAll && <option value="none">Not in a class</option>}
              {classOptions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
            {viewAll && (
              <FilterSelect name="status" label="Status" value={status}>
                <option value="active">Active</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="graduated">Graduated</option>
              </FilterSelect>
            )}
            {filtered && (
              <Link href={schoolPath(slug, "students")} className={buttonStyles("ghost")}>
                Clear
              </Link>
            )}
          </FilterForm>
        }
      >
        {result.rows.length === 0 ? (
          <EmptyState
            plain
            icon={<Users />}
            title={filtered ? "No students match" : "No students yet"}
            description={
              filtered
                ? "Try another search or filter."
                : canManage
                  ? "Add your first student to get started."
                  : "Students appear here once they join your classes."
            }
          />
        ) : (
          <Table>
            <caption className="sr-only">Students</caption>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH className="hidden sm:table-cell">Admission no.</TH>
                <TH>Class</TH>
                <TH className="hidden md:table-cell">Primary contact</TH>
              </tr>
            </THead>
            <TBody>
              {result.rows.map((s) => (
                <TR key={s.id} className="relative">
                  <TD>
                    <span className="flex items-center gap-3">
                      <Avatar
                        initials={initials(s.fullName)}
                        photo={s.photo ? schoolPath(slug, `students/${s.id}/photo`) : undefined}
                      />
                      <span className="min-w-0">
                        <Link
                          href={schoolPath(slug, `students/${s.id}`)}
                          className="font-medium text-ink after:absolute after:inset-0 hover:underline"
                        >
                          {s.fullName}
                        </Link>
                        <span className="block font-mono text-xs text-ink-3 sm:hidden">
                          {s.admissionNumber}
                        </span>
                      </span>
                    </span>
                  </TD>
                  <TD className="hidden font-mono text-sm sm:table-cell">{s.admissionNumber}</TD>
                  <TD>{s.className ?? <span className="text-ink-3">Not in a class</span>}</TD>
                  <TD className="hidden md:table-cell">
                    {s.primaryContact ? (
                      <>
                        {s.primaryContact.name}
                        {s.primaryContact.phone && (
                          <span className="block text-sm text-ink-3">
                            {formatPhone(s.primaryContact.phone)}
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-ink-3">None recorded</span>
                    )}
                  </TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </ListCard>
      <PageNav label="Student pages" page={result.page} pages={pages} href={pageHref} />
    </div>
  );
  // People who add students get the offline registration queue (registration-queue.tsx).
  return canManage ? (
    <RegistrationQueueProvider school={slug} userId={ctx.userId} action={syncOperationsAction}>
      {content}
    </RegistrationQueueProvider>
  ) : (
    content
  );
}

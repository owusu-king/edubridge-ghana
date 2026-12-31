import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarRange } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSelect } from "@/components/ui/filters";
import { FormDialog } from "@/components/ui/form-dialog";
import { EmptyState, PageBar, PageHeader, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { getMovePreview, type MoveTerm } from "@/server/academics/term-move";
import { allowed } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { destinationValue } from "@/lib/term-move";
import { requireTenant } from "@/web/auth";
import { makeTermCurrentAction, moveStudentsAction, undoMoveAction } from "../actions";
import { MoveForm, type DestinationOption } from "./move-form";

export const metadata: Metadata = { title: "Move students" };

const label = (t: MoveTerm) => `${t.name}, ${t.yearName}`;

export default async function MoveStudentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "academics.manage")) notFound();
  const slug = ctx.tenant.slug;
  const header = (
    <PageHeader
      title="Move students"
      back={{ href: schoolPath(slug, "classes"), label: "Classes" }}
      description="You can undo a move until fees, registers or marks are recorded."
      help="Moves every class to a new term, or up a level for a new year. Check where each class goes first."
    />
  );
  if (ctx.campusIds !== null)
    return (
      <div className="space-y-6">
        {header}
        <Alert tone="info">Moving students needs access to every campus. Ask a colleague who has it.</Alert>
      </div>
    );

  const [preview, campuses] = await Promise.all([
    getMovePreview(db(), ctx, { from: search.from, to: search.to }),
    listCampuses(db(), ctx),
  ]);
  const { from, to } = preview;
  const multiCampus = campuses.filter((c) => c.status === "active").length > 1;
  const campusName = (id: string) => campuses.find((c) => c.id === id)?.name ?? null;
  const options: DestinationOption[] = [
    ...preview.destinations.map((c) => ({
      value: c.id,
      label: multiCampus ? `${c.name} (${campusName(c.campusId)})` : c.name,
    })),
    ...(preview.newYear ? [{ value: "graduate", label: "Graduate (leaving the school)" }] : []),
    { value: "none", label: "Don't move" },
  ];

  return (
    <div className="space-y-6">
      {header}

      {preview.terms.length > 1 && from && (
        <PageBar>
          <FilterForm action={schoolPath(slug, "classes/move")} label="Choose terms">
            <FilterSelect name="from" label="From" value={from.id} className="max-sm:basis-full sm:min-w-52">
              {preview.terms.map((t) => (
                <option key={t.id} value={t.id}>
                  From {label(t)}
                  {t.isCurrent ? " (current)" : ""}
                </option>
              ))}
            </FilterSelect>
            {to && (
              <FilterSelect name="to" label="To" value={to.id} className="max-sm:basis-full sm:min-w-52">
                {preview.terms
                  .filter((t) => t.startsOn > from.startsOn)
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      To {label(t)}
                      {t.isCurrent ? " (current)" : ""}
                    </option>
                  ))}
              </FilterSelect>
            )}
          </FilterForm>
        </PageBar>
      )}

      {!from || !to ? (
        <EmptyState
          icon={<CalendarRange />}
          title="No later term"
          description="Add the next academic year and its terms first."
          action={
            <Link href={schoolPath(slug, "settings/calendar")} className={buttonStyles("primary")}>
              Open the calendar
            </Link>
          }
        />
      ) : preview.classes.length === 0 ? (
        <EmptyState
          icon={<CalendarRange />}
          title={`No students in ${label(from)}`}
          description="Choose a term with students."
        />
      ) : (
        <Section
          title={`${label(from)} to ${label(to)}`}
          description={
            preview.newYear
              ? "New year: classes go up a level and the last level graduates."
              : "Same year: classes stay as they are."
          }
          aside={
            !to.isCurrent && (
              <FormDialog
                trigger={`Make ${to.name} current`}
                title={`Make ${label(to)} current?`}
                description="Fees, registers and Home open on the current term."
                submitLabel="Make current"
                action={makeTermCurrentAction.bind(null, slug, to.id)}
              />
            )
          }
        >
          {preview.alreadyPlaced > 0 && (
            <Alert tone="info">
              {preview.alreadyPlaced} {preview.alreadyPlaced === 1 ? "student is" : "students are"} already in
              a {label(to)} class and will not move.
            </Alert>
          )}
          <MoveForm
            key={`${from.id}:${to.id}`}
            fromTermId={from.id}
            toTermId={to.id}
            toLabel={label(to)}
            newYear={preview.newYear}
            options={options}
            action={moveStudentsAction.bind(null, slug)}
            classes={preview.classes.map((c) => ({
              id: c.cls.id,
              name: c.cls.name,
              campusName: multiCampus ? campusName(c.cls.campusId) : null,
              destination: destinationValue(c.destination),
              students: c.students,
            }))}
          />
        </Section>
      )}

      {preview.moves.length > 0 && (
        <Section title="Recent moves">
          <TableFrame>
            <Table>
              <caption className="sr-only">Recent moves</caption>
              <THead>
                <tr>
                  <TH>Move</TH>
                  <TH className="text-right">Placed</TH>
                  <TH className="hidden text-right sm:table-cell">Graduated</TH>
                  <TH className="hidden md:table-cell">By</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {preview.moves.map((m) => (
                  <TR key={m.id}>
                    <TD>
                      <span className="text-ink">
                        {m.from} to {m.to}
                      </span>
                      <span className="block text-sm text-ink-3">
                        {formatDateTime(m.createdAt, ctx.tenant.timezone)}
                      </span>
                    </TD>
                    <TD className="text-right tabular-nums">{m.placed}</TD>
                    <TD className="hidden text-right tabular-nums sm:table-cell">{m.graduated}</TD>
                    <TD className="hidden md:table-cell">{m.by}</TD>
                    <TD className="text-right">
                      {m.undoneAt ? (
                        <StatusText tone="neutral">Undone</StatusText>
                      ) : (
                        <FormDialog
                          trigger="Undo"
                          triggerSize="sm"
                          triggerVariant="ghost"
                          triggerLabel={`Undo the move from ${m.from} to ${m.to}`}
                          title="Undo this move?"
                          description={`Removes ${m.placed} class placements in ${m.to}${m.graduated ? ` and makes ${m.graduated} graduates active again` : ""}.`}
                          submitLabel="Undo move"
                          danger
                          action={undoMoveAction.bind(null, slug, m.id)}
                        />
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        </Section>
      )}
    </div>
  );
}

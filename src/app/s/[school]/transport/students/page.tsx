import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listAssignableStudents, listAssignments, listStopChoices } from "@/server/transport/assignments";
import { formatMoney } from "@/lib/money";
import { RIDE_DIRECTION_LABELS } from "@/lib/transport";
import { requireTenant } from "@/web/auth";
import { assignStudentAction, endAssignmentAction } from "../actions";
import { AssignDialog } from "../transport-controls";

export const metadata: Metadata = { title: "Transport · Students" };

/** Who rides which route and stop this term (TRN-01c), with the fare billing will charge. */
export default async function TransportStudentsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.view")) notFound();
  const slug = ctx.tenant.slug;
  const manage = allowed(ctx, "transport.manage");
  const [{ termId, assignments }, students, stops] = await Promise.all([
    listAssignments(db(), ctx),
    manage ? listAssignableStudents(db(), ctx) : Promise.resolve([]),
    manage ? listStopChoices(db(), ctx) : Promise.resolve([]),
  ]);

  const left = assignments.filter((a) => a.leftSchool);

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          manage &&
          termId &&
          stops.length > 0 && (
            <AssignDialog action={assignStudentAction.bind(null, slug)} students={students} stops={stops} />
          )
        }
      >
        <p className="text-sm text-ink-3">
          {termId
            ? `${assignments.length} ${assignments.length === 1 ? "rider" : "riders"} this term`
            : "Set the current term in Settings, Calendar first."}
        </p>
      </PageBar>
      {termId && assignments.length === 0 && (
        <EmptyState
          title="No riders yet"
          description={
            manage && stops.length === 0 ? "Add a route and its stops first." : "Add the students who ride."
          }
        />
      )}
      {left.length > 0 && (
        <Alert tone="info">
          {left.length === 1 ? `${left[0]!.student} has` : `${left.length} students here have`} left the
          school. Take {left.length === 1 ? "them" : "each"} off the route to free the place.
        </Alert>
      )}
      {assignments.length > 0 && (
        <TableFrame>
          <Table>
            <caption className="sr-only">Students on school buses this term</caption>
            <THead>
              <tr>
                <TH>Student</TH>
                <TH>Route and stop</TH>
                <TH className="hidden md:table-cell">Rides</TH>
                <TH className="hidden text-right sm:table-cell">Fare</TH>
                {manage && (
                  <TH>
                    <span className="sr-only">Take off</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {assignments.map((a) => (
                <TR key={a.id}>
                  <TD>
                    <span className="font-medium text-ink">{a.student}</span>
                    {a.leftSchool ? (
                      <span className="block text-sm">
                        <StatusText tone="caution">Has left the school</StatusText>
                      </span>
                    ) : (
                      <span className="block text-sm text-ink-3">{a.className ?? "No class this term"}</span>
                    )}
                  </TD>
                  <TD>
                    {a.route}
                    <span className="block text-sm text-ink-3">{a.stop}</span>
                  </TD>
                  <TD className="hidden md:table-cell">{RIDE_DIRECTION_LABELS[a.direction]}</TD>
                  <TD className="hidden text-right tabular-nums sm:table-cell">
                    {a.farePesewas === null ? (
                      <span className="text-ink-3">Not set</span>
                    ) : (
                      formatMoney(a.farePesewas, ctx.tenant.currencyCode)
                    )}
                  </TD>
                  {manage && (
                    <TD className="w-px py-1.5 text-right">
                      <RowActionMenu
                        label={`More actions for ${a.student}`}
                        items={[
                          {
                            label: "Take off the route",
                            danger: true,
                            action: endAssignmentAction.bind(null, slug, a.id),
                          },
                        ]}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </div>
  );
}

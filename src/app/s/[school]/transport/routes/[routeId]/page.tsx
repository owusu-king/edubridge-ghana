import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge, StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar, PageHeader, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listAssignments } from "@/server/transport/assignments";
import { getRoute, listVehicles } from "@/server/transport/setup";
import { formatMoney, minorToInput } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { RIDE_DIRECTION_LABELS, fareFor } from "@/lib/transport";
import { requireTenant } from "@/web/auth";
import {
  saveRouteAction,
  saveStopAction,
  setFaresAction,
  setRouteArchivedAction,
  setStopArchivedAction,
} from "../../actions";
import { FaresForm, RouteDialog, StopDialog } from "../../transport-controls";

export const metadata: Metadata = { title: "Transport · Route" };

/** One route: its stops in order with times and fares, and who rides it this term. */
export default async function TransportRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string; routeId: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school, routeId }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.view")) notFound();
  const route = await getRoute(db(), ctx, routeId);
  if (!route) notFound();
  const slug = ctx.tenant.slug;
  const currency = ctx.tenant.currencyCode;
  const manage = allowed(ctx, "transport.manage");
  const fares = allowed(ctx, "fees.manage");
  const base = schoolPath(slug, `transport/routes/${route.id}`);
  const views = [
    { id: "stops", label: "Stops", href: base },
    { id: "students", label: "Students", href: `${base}?view=students`, count: route.riders },
    ...(fares ? [{ id: "fares", label: "Fares", href: `${base}?view=fares` }] : []),
  ];
  const view = views.find((v) => v.id === search.view)?.id ?? "stops";
  const [vehicles, { assignments }] = await Promise.all([
    manage ? listVehicles(db(), ctx) : [],
    view === "students" ? listAssignments(db(), ctx, route.id) : { assignments: [] },
  ]);
  // Archived stops last, where they can be put back.
  const stops = route.stopList.filter((s) => s.status === "active");
  const archivedStops = route.stopList.filter((s) => s.status === "archived");

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "transport"), label: "Routes" }}
        title={route.name}
        status={route.status === "archived" && <StatusText tone="neutral">Archived</StatusText>}
        description={`${route.vehicle ?? "No vehicle chosen"} · ${route.riders} ${route.riders === 1 ? "student" : "students"} this term`}
        actions={
          manage && (
            <>
              <RouteDialog
                action={saveRouteAction.bind(null, slug, route.id)}
                vehicles={vehicles.filter((v) => v.status === "active" || v.id === route.vehicleId)}
                route={{ name: route.name, vehicleId: route.vehicleId }}
              />
              <RowActionMenu
                label={`More actions for ${route.name}`}
                size="md"
                items={[
                  {
                    label: route.status === "active" ? "Archive route" : "Restore route",
                    danger: route.status === "active",
                    action: setRouteArchivedAction.bind(null, slug, route.id, route.status === "active"),
                  },
                ]}
              />
            </>
          )
        }
      />

      <PageBar
        actions={
          view === "stops" &&
          manage && <StopDialog action={saveStopAction.bind(null, slug, route.id, null)} />
        }
      >
        <Views label="Route" views={views} current={view} />
      </PageBar>

      {view === "stops" &&
        (stops.length + archivedStops.length === 0 ? (
          <EmptyState title="No stops yet" description="Add the stops in morning order, then students." />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Stops on {route.name}</caption>
              <THead>
                <tr>
                  <TH className="hidden w-10 sm:table-cell">#</TH>
                  <TH>Stop</TH>
                  <TH>Morning</TH>
                  <TH>Afternoon</TH>
                  <TH className="hidden text-right sm:table-cell">Fare</TH>
                  {manage && (
                    <TH>
                      <span className="sr-only">Change</span>
                    </TH>
                  )}
                </tr>
              </THead>
              <TBody>
                {[...stops, ...archivedStops].map((s) => {
                  const fare = fareFor(route.farePesewas, s.farePesewas);
                  return (
                    <TR key={s.id}>
                      <TD className="hidden text-ink-3 tabular-nums sm:table-cell">{s.sequence}</TD>
                      <TD className="font-medium text-ink">
                        {s.name}
                        {s.status === "archived" && <Badge className="ml-2">Archived</Badge>}
                      </TD>
                      <TD className="tabular-nums">{s.morningTime ?? "—"}</TD>
                      <TD className="tabular-nums">{s.afternoonTime ?? "—"}</TD>
                      <TD className="hidden text-right tabular-nums sm:table-cell">
                        {fare === null ? (
                          <span className="text-ink-3">Not set</span>
                        ) : (
                          formatMoney(fare, currency)
                        )}
                      </TD>
                      {manage && (
                        <TD className="w-px py-1.5 text-right">
                          <RowActionMenu
                            label={`More actions for ${s.name}`}
                            items={[
                              s.status === "active" && {
                                label: "Edit",
                                dialog: (
                                  <StopDialog
                                    action={saveStopAction.bind(null, slug, route.id, s.id)}
                                    stop={s}
                                  />
                                ),
                              },
                              {
                                label: s.status === "active" ? "Archive" : "Restore",
                                danger: s.status === "active",
                                action: setStopArchivedAction.bind(
                                  null,
                                  slug,
                                  route.id,
                                  s.id,
                                  s.status === "active",
                                ),
                              },
                            ]}
                          />
                        </TD>
                      )}
                    </TR>
                  );
                })}
              </TBody>
            </Table>
          </TableFrame>
        ))}

      {view === "fares" && (
        <Section
          title="Fares"
          description="Per term. New fares apply to students not yet billed; others show as differences under Fees, Billing."
        >
          <FaresForm
            action={setFaresAction.bind(null, slug, route.id)}
            currency={currency}
            routeFare={minorToInput(route.farePesewas, currency)}
            stops={stops.map((s) => ({
              id: s.id,
              name: s.name,
              fare: minorToInput(s.farePesewas, currency),
            }))}
          />
        </Section>
      )}

      {view === "students" &&
        (assignments.length === 0 ? (
          <EmptyState title="No students on this route" description="Add riders under Students." />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Students on {route.name} this term</caption>
              <THead>
                <tr>
                  <TH>Student</TH>
                  <TH>Stop</TH>
                  <TH className="hidden sm:table-cell">Rides</TH>
                </tr>
              </THead>
              <TBody>
                {assignments.map((a) => (
                  <TR key={a.id}>
                    <TD>
                      <span className="font-medium text-ink">{a.student}</span>
                      <span className="block text-sm text-ink-3">{a.className ?? "No class this term"}</span>
                    </TD>
                    <TD>
                      {a.stop}
                      <span className="block text-sm text-ink-3 sm:hidden">
                        {RIDE_DIRECTION_LABELS[a.direction]}
                      </span>
                    </TD>
                    <TD className="hidden sm:table-cell">{RIDE_DIRECTION_LABELS[a.direction]}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        ))}
    </div>
  );
}

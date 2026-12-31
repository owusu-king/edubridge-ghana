import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listVehicles } from "@/server/transport/setup";
import { formatPhone } from "@/lib/phone";
import { requireTenant } from "@/web/auth";
import { saveVehicleAction, setVehicleArchivedAction } from "../actions";
import { VehicleDialog } from "../transport-controls";

export const metadata: Metadata = { title: "Transport · Vehicles" };

/** The school's vehicles, drivers and attendants (TRN-01a). */
export default async function TransportVehiclesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.view")) notFound();
  const slug = ctx.tenant.slug;
  const manage = allowed(ctx, "transport.manage");
  const vehicles = await listVehicles(db(), ctx);
  const person = (name: string | null, phone: string | null) =>
    [name, phone && formatPhone(phone)].filter(Boolean).join(", ") || "—";

  const inUse = vehicles.filter((v) => v.status === "active").length;

  return (
    <div className="space-y-6">
      <PageBar actions={manage && <VehicleDialog action={saveVehicleAction.bind(null, slug, null)} />}>
        <p className="text-sm text-ink-3">
          {inUse} {inUse === 1 ? "vehicle" : "vehicles"} in use
        </p>
      </PageBar>
      {vehicles.length === 0 ? (
        <EmptyState title="No vehicles yet" description="Add each bus with its driver." />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Vehicles</caption>
            <THead>
              <tr>
                <TH>Vehicle</TH>
                <TH className="hidden sm:table-cell">Driver</TH>
                <TH className="hidden md:table-cell">Attendant</TH>
                {manage && (
                  <TH>
                    <span className="sr-only">Change</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {vehicles.map((v) => (
                <TR key={v.id}>
                  <TD>
                    <span className="font-medium text-ink">{v.name}</span>
                    <span className="block text-sm text-ink-3">
                      {[v.registration, v.seats && `${v.seats} seats`].filter(Boolean).join(" · ") || " "}
                    </span>
                    {v.status === "archived" && <StatusText tone="neutral">Archived</StatusText>}
                  </TD>
                  <TD className="hidden sm:table-cell">{person(v.driverName, v.driverPhone)}</TD>
                  <TD className="hidden md:table-cell">{person(v.attendantName, v.attendantPhone)}</TD>
                  {manage && (
                    <TD className="w-px py-1.5 text-right">
                      <RowActionMenu
                        label={`More actions for ${v.name}`}
                        items={[
                          v.status === "active" && {
                            label: "Edit",
                            dialog: (
                              <VehicleDialog
                                action={saveVehicleAction.bind(null, slug, v.id)}
                                vehicle={{
                                  ...v,
                                  displayPhone: {
                                    driver: v.driverPhone ? formatPhone(v.driverPhone) : "",
                                    attendant: v.attendantPhone ? formatPhone(v.attendantPhone) : "",
                                  },
                                }}
                              />
                            ),
                          },
                          {
                            label: v.status === "active" ? "Archive" : "Restore",
                            danger: v.status === "active",
                            action: setVehicleArchivedAction.bind(null, slug, v.id, v.status === "active"),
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

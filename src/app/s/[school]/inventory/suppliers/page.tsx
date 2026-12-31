import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Truck } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listSuppliers } from "@/server/inventory/suppliers";
import { formatPhone } from "@/lib/phone";
import { requireTenant } from "@/web/auth";
import { saveSupplierAction, setSupplierArchivedAction } from "../actions";
import { SupplierDialog } from "../inventory-controls";

export const metadata: Metadata = { title: "Inventory · Suppliers" };

/** The school's suppliers (INV-02a). */
export default async function SuppliersPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "inventory.view")) notFound();
  const slug = ctx.tenant.slug;
  const manage = allowed(ctx, "inventory.manage");
  const suppliers = await listSuppliers(db(), ctx);

  const add = manage && <SupplierDialog action={saveSupplierAction.bind(null, slug, null)} />;
  const active = suppliers.filter((s) => s.status === "active").length;

  return (
    <div className="space-y-6">
      {suppliers.length > 0 && (
        <PageBar actions={add}>
          <p className="text-sm text-ink-3">
            {active} {active === 1 ? "supplier" : "suppliers"}
          </p>
        </PageBar>
      )}
      {suppliers.length === 0 ? (
        <EmptyState
          icon={<Truck />}
          title="No suppliers yet"
          description="Add who the school buys from."
          action={add}
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Suppliers</caption>
            <THead>
              <tr>
                <TH>Supplier</TH>
                <TH className="hidden sm:table-cell">Contact</TH>
                {manage && (
                  <TH>
                    <span className="sr-only">Change</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {suppliers.map((s) => (
                <TR key={s.id}>
                  <TD>
                    <span className="font-medium text-ink">{s.name}</span>
                    {s.note && <span className="block text-sm text-ink-3">{s.note}</span>}
                    {s.status === "archived" && <StatusText tone="neutral">Archived</StatusText>}
                  </TD>
                  <TD className="hidden sm:table-cell">
                    {[s.contactName, s.phone && formatPhone(s.phone), s.email].filter(Boolean).join(" · ") ||
                      "—"}
                  </TD>
                  {manage && (
                    <TD className="w-px py-1.5 text-right">
                      <RowActionMenu
                        label={`More actions for ${s.name}`}
                        items={[
                          s.status === "active" && {
                            label: "Edit",
                            dialog: (
                              <SupplierDialog
                                action={saveSupplierAction.bind(null, slug, s.id)}
                                supplier={{ ...s, phone: s.phone ? formatPhone(s.phone) : "" }}
                              />
                            ),
                          },
                          {
                            label: s.status === "active" ? "Archive" : "Restore",
                            danger: s.status === "active",
                            action: setSupplierArchivedAction.bind(null, slug, s.id, s.status === "active"),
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

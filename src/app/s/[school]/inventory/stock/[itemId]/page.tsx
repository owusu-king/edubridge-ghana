import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { PageHeader, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getStockItem } from "@/server/inventory/stock";
import { listSuppliers } from "@/server/inventory/suppliers";
import { formatDateTime } from "@/lib/format";
import { MOVEMENT_LABELS } from "@/lib/inventory";
import { formatMoney } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { recordMovementAction, saveStockItemAction, setStockItemArchivedAction } from "../../actions";
import { MovementDialog, StockItemDialog } from "../../inventory-controls";

export const metadata: Metadata = { title: "Inventory · Item" };

/** One stock item: on hand, receive, issue, correct the count, and every movement (INV-01a). */
export default async function StockItemPage({
  params,
}: {
  params: Promise<{ school: string; itemId: string }>;
}) {
  const { school, itemId } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "inventory.view")) notFound();
  const data = await getStockItem(db(), ctx, itemId);
  if (!data) notFound();
  const { item, movements } = data;
  const slug = ctx.tenant.slug;
  const currency = ctx.tenant.currencyCode;
  const tz = ctx.tenant.timezone;
  const manage = allowed(ctx, "inventory.manage") && item.status === "active";
  const suppliers = manage ? (await listSuppliers(db(), ctx)).filter((s) => s.status === "active") : [];
  const move = recordMovementAction.bind(null, slug, item.id);

  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "inventory"), label: "Stock" }}
        title={item.name}
        status={
          item.status === "archived" ? (
            <StatusText tone="neutral">Archived</StatusText>
          ) : (
            item.low && <StatusText tone="caution">Low: order more</StatusText>
          )
        }
        description={
          <>
            <span className="font-medium text-ink tabular-nums">
              {item.onHand} {item.unit}
            </span>{" "}
            on hand
            {item.reorderLevel !== null && ` · reorder at ${item.reorderLevel}`}
            {item.category && ` · ${item.category}`}
          </>
        }
        actions={
          allowed(ctx, "inventory.manage") && (
            <>
              {manage && (
                <>
                  <MovementDialog
                    action={move}
                    kind="received"
                    unit={item.unit}
                    onHand={item.onHand}
                    suppliers={suppliers}
                    currency={currency}
                  />
                  <MovementDialog
                    action={move}
                    kind="issued"
                    unit={item.unit}
                    onHand={item.onHand}
                    suppliers={[]}
                    currency={currency}
                  />
                </>
              )}
              <RowActionMenu
                label={`More actions for ${item.name}`}
                size="md"
                items={[
                  manage && {
                    label: "Correct the count",
                    dialog: (
                      <MovementDialog
                        action={move}
                        kind="counted"
                        unit={item.unit}
                        onHand={item.onHand}
                        suppliers={[]}
                        currency={currency}
                      />
                    ),
                  },
                  manage && {
                    label: "Edit item",
                    dialog: (
                      <StockItemDialog action={saveStockItemAction.bind(null, slug, item.id)} item={item} />
                    ),
                  },
                  {
                    label: item.status === "active" ? "Archive" : "Restore",
                    danger: item.status === "active",
                    action: setStockItemArchivedAction.bind(null, slug, item.id, item.status === "active"),
                  },
                ]}
              />
            </>
          )
        }
      />

      <Section title="Movements" description="Entries cannot be edited or removed.">
        {movements.length === 0 ? (
          <p className="text-base text-ink-3">Nothing yet. Receive stock to start.</p>
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Stock movements of {item.name}</caption>
              <THead>
                <tr>
                  <TH>When</TH>
                  <TH className="hidden sm:table-cell">Movement</TH>
                  <TH className="text-right">Quantity</TH>
                  <TH className="hidden sm:table-cell">Details</TH>
                  <TH className="hidden lg:table-cell">By</TH>
                </tr>
              </THead>
              <TBody>
                {movements.map((m) => (
                  <TR key={m.id}>
                    <TD className="whitespace-nowrap">
                      {formatDateTime(m.recordedAt, tz)}
                      <span className="block text-sm text-ink-3 sm:hidden">{MOVEMENT_LABELS[m.kind]}</span>
                    </TD>
                    <TD className="hidden sm:table-cell">{MOVEMENT_LABELS[m.kind]}</TD>
                    <TD className="text-right tabular-nums">
                      {m.quantity > 0 ? `+${m.quantity}` : m.quantity}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {[
                        m.issuedTo && `to ${m.issuedTo}`,
                        m.supplier && `from ${m.supplier}`,
                        m.unitCostMinor !== null && `${formatMoney(m.unitCostMinor, currency)} each`,
                        m.purchaseRequestId && "from a purchase request",
                        m.reason,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </TD>
                    <TD className="hidden lg:table-cell">{m.recordedBy}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </Section>
    </div>
  );
}

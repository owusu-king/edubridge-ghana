import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReceiptText } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listFeeItems, SUGGESTED_FEE_ITEMS } from "@/server/fees/structure";
import { requireTenant } from "@/web/auth";
import {
  addFeeItemAction,
  renameFeeItemAction,
  setFeeItemStatusAction,
  setupFeeItemsAction,
} from "../actions";
import { AddFeeItemDialog, FeeItemActions, SetupFeeItemsDialog } from "../fee-controls";
import { FEE_CATEGORY_LABELS } from "@/server/fees/structure";
import { saveFeeItemDetailsAction } from "../finance-actions";

export const metadata: Metadata = { title: "Fees · Fee items" };

export default async function FeeItemsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "fees.view")) notFound();
  const slug = ctx.tenant.slug;
  const canManage = allowed(ctx, "fees.manage") && ctx.campusIds === null;
  const items = await listFeeItems(db(), ctx);

  return (
    <Section
      title="Fee items"
      help="What your school charges for, in the order bills show it."
      aside={
        canManage &&
        items.length > 0 && <AddFeeItemDialog primary action={addFeeItemAction.bind(null, slug)} />
      }
    >
      {items.length === 0 ? (
        <EmptyState
          icon={<ReceiptText />}
          title="No fee items yet"
          description={canManage ? "Start with common items or add your own." : "No fee items set up yet."}
          action={
            canManage && (
              <div className="flex flex-wrap justify-center gap-2">
                <SetupFeeItemsDialog
                  action={setupFeeItemsAction.bind(null, slug)}
                  names={SUGGESTED_FEE_ITEMS}
                />
                <AddFeeItemDialog action={addFeeItemAction.bind(null, slug)} />
              </div>
            )
          }
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Fee items</caption>
            <THead>
              <tr>
                <TH>Item</TH>
                <TH className="hidden sm:table-cell">Category</TH>
                <TH className="hidden sm:table-cell">Billed to</TH>
                <TH>Status</TH>
                {canManage && (
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {items.map((item) => (
                <TR key={item.id}>
                  <TD className="font-medium text-ink">
                    {item.name}
                    <span className="block text-sm font-normal text-ink-3 sm:hidden">
                      {FEE_CATEGORY_LABELS[item.category]}
                      {item.optional && ", optional"}
                    </span>
                  </TD>
                  <TD className="hidden sm:table-cell">{FEE_CATEGORY_LABELS[item.category]}</TD>
                  <TD className="hidden sm:table-cell">{item.optional ? "Optional" : "All students"}</TD>
                  <TD>
                    {item.status === "active" ? (
                      <StatusText tone="positive">In use</StatusText>
                    ) : (
                      <StatusText tone="neutral">Archived</StatusText>
                    )}
                  </TD>
                  {canManage && (
                    <TD className="text-right whitespace-nowrap">
                      <FeeItemActions
                        item={{
                          name: item.name,
                          category: item.category,
                          optional: item.optional,
                          archived: item.status === "archived",
                        }}
                        categories={Object.entries(FEE_CATEGORY_LABELS)}
                        rename={renameFeeItemAction.bind(null, slug, item.id)}
                        saveDetails={saveFeeItemDetailsAction.bind(null, slug, item.id)}
                        setStatus={setFeeItemStatusAction.bind(
                          null,
                          slug,
                          item.id,
                          item.status === "active" ? "archived" : "active",
                        )}
                      />
                    </TD>
                  )}
                </TR>
              ))}
            </TBody>
          </Table>
        </TableFrame>
      )}
    </Section>
  );
}

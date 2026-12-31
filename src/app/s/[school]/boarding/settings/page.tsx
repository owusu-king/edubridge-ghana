import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingRow, SettingRows } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { getBoardingFeeSettings } from "@/server/boarding/houses";
import { db } from "@/server/db/client";
import { requireTenant } from "@/web/auth";
import { setFeeItemAction } from "../actions";
import { FeeItemForm } from "../boarding-controls";

export const metadata: Metadata = { title: "Boarding · Settings" };

/** How boarding is billed (BRD-02): for those who manage fees. */
export default async function BoardingSettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "boarding.view") || !allowed(ctx, "fees.manage")) notFound();
  const settings = await getBoardingFeeSettings(db(), ctx);
  return (
    <SettingRows>
      <SettingRow
        title="Fees"
        description="Billed as an optional fee item, only to students with a bed that term. Set amounts under Fees."
      >
        {settings.optionalItems.length === 0 ? (
          <p className="text-base text-ink-3">
            Add an optional fee item called Boarding under Fees, Items first.
          </p>
        ) : (
          <FeeItemForm
            action={setFeeItemAction.bind(null, ctx.tenant.slug)}
            items={settings.optionalItems}
            current={settings.feeItemId}
          />
        )}
      </SettingRow>
    </SettingRows>
  );
}

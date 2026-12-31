import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChoiceForm } from "@/components/ui/action-forms";
import { SettingRow, SettingRows } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getTransportSettings } from "@/server/transport/setup";
import { requireTenant } from "@/web/auth";
import { setFeeItemAction, setFinishTimesAction, setNotifyAction } from "../actions";
import { FeeItemForm, FinishTimesForm } from "../transport-controls";

export const metadata: Metadata = { title: "Transport · Settings" };

/** How transport is billed (TRN-02a), whether families are told (TRN-03b), and when trips should be finished (TRN-08). */
export default async function TransportSettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.view")) notFound();
  const slug = ctx.tenant.slug;
  const settings = await getTransportSettings(db(), ctx);
  const current = settings.optionalItems.find((i) => i.id === settings.feeItemId);

  return (
    <SettingRows>
      <SettingRow
        title="Fees"
        description="Billed as an optional fee item, only to students on a route, at their stop's fare."
      >
        {allowed(ctx, "fees.manage") ? (
          settings.optionalItems.length === 0 ? (
            <p className="text-base text-ink-3">
              Add an optional fee item called Transport under Fees, Items first.
            </p>
          ) : (
            <FeeItemForm
              action={setFeeItemAction.bind(null, slug)}
              items={settings.optionalItems}
              current={settings.feeItemId}
            />
          )
        ) : (
          <p className="text-base text-ink">
            {current ? `Billed as ${current.name}.` : "Not billed from routes."}
            <span className="block text-sm text-ink-3">The Proprietor or Accountant chooses this.</span>
          </p>
        )}
      </SettingRow>

      <SettingRow title="Families">
        {allowed(ctx, "transport.manage") ? (
          <ChoiceForm
            action={setNotifyAction.bind(null, slug)}
            name="notify"
            label="When a child gets on or off"
            value={settings.notifyFamilies ? "on" : "off"}
            options={[
              {
                value: "on",
                label: "Tell their family",
                description:
                  "A free notification that says only that there is a bus update. Times show in the parent view.",
              },
              {
                value: "off",
                label: "Do not tell them",
                description: "The parent view still shows the times.",
              },
            ]}
          />
        ) : (
          <p className="text-base text-ink">
            {settings.notifyFamilies
              ? "Families are told when their child gets on or off."
              : "Families are not told."}
          </p>
        )}
      </SettingRow>

      <SettingRow
        title="Unfinished trips"
        description="The office is told if a trip is not finished by these times."
      >
        {allowed(ctx, "transport.manage") ? (
          <FinishTimesForm
            action={setFinishTimesAction.bind(null, slug)}
            morning={settings.morningFinishBy}
            afternoon={settings.afternoonFinishBy}
          />
        ) : (
          <p className="text-base text-ink">
            Mornings by {settings.morningFinishBy ?? "no set time"}, afternoons by{" "}
            {settings.afternoonFinishBy ?? "no set time"}.
          </p>
        )}
      </SettingRow>
    </SettingRows>
  );
}

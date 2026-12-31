import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SettingRow, SettingRows } from "@/components/ui/layout";
import { allowed, ROLE_LABELS } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { db } from "@/server/db/client";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import { SwitchesForm, VoidPolicyForm } from "../preference-forms";
import { saveMfaPolicyAction, saveOfflineReceiptsAction, saveVoidPolicyAction } from "./actions";
import { MfaPolicyForm } from "./policy-form";

export const metadata: Metadata = { title: "Settings · Security" };

const POLICY_ROLES = ["owner", "headteacher", "admin", "bursar", "teacher"] as const;

export default async function SecuritySettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "security.manage")) notFound();
  const preferences = await getSchoolPreferences(db(), ctx);
  return (
    <SettingRows>
      <SettingRow
        title="Two-step verification"
        description="Recommended for anyone who sees fees or manages access. Only Proprietors can change this."
      >
        <MfaPolicyForm
          action={saveMfaPolicyAction.bind(null, ctx.tenant.slug)}
          options={POLICY_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
          selected={ctx.tenant.mfaRequiredRoles}
        />
      </SettingRow>
      <SettingRow
        title="Voiding receipts"
        description="The payment stays on record, marked void with the reason."
      >
        <VoidPolicyForm
          action={saveVoidPolicyAction.bind(null, ctx.tenant.slug)}
          accountantsCanVoid={preferences.accountantsCanVoid}
        />
      </SettingRow>
      <SettingRow
        title="Payments without a connection"
        description="Accountants give a provisional receipt while offline. The official receipt follows on reconnecting."
      >
        <SwitchesForm
          action={saveOfflineReceiptsAction.bind(null, ctx.tenant.slug)}
          switches={[
            {
              name: "offlineReceiptsEnabled",
              label: "Allow provisional receipts offline",
              note: "Off by default. Amounts reach the ledger only once sent, and each is audited.",
              checked: preferences.offlineReceiptsEnabled,
            },
          ]}
        />
      </SettingRow>
    </SettingRows>
  );
}

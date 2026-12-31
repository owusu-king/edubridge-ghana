import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Facts, SettingRow, SettingRows } from "@/components/ui/layout";
import { getSchoolAiUsage } from "@/server/ai/gateway";
import { assistantStatus } from "@/server/assistant/service";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getSchoolPreferences } from "@/server/tenancy/preferences";
import { requireTenant } from "@/web/auth";
import { SwitchesForm } from "../preference-forms";
import { saveAssistantPreferencesAction } from "./actions";

export const metadata: Metadata = { title: "Settings · Assistant" };

/** The Proprietor's controls for the school assistant (AI), with what it sends and to whom. */
export default async function AssistantSettingsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "assistant.manage")) notFound();
  const [prefs, status, usage] = await Promise.all([
    getSchoolPreferences(db(), ctx),
    assistantStatus(db(), ctx),
    getSchoolAiUsage(db(), ctx),
  ]);
  return (
    <SettingRows>
      <SettingRow
        title="School assistant (AI)"
        description="Answers questions about the school for leaders and the Accountant. Read-only; every question is recorded."
      >
        {!status.platform && (
          <p className="text-sm text-ink-3">
            EduBridge has not switched the assistant on yet. Your choice applies once it does.
          </p>
        )}
        <SwitchesForm
          action={saveAssistantPreferencesAction.bind(null, ctx.tenant.slug)}
          switches={[
            {
              name: "assistantEnabled",
              label: "Let staff use the assistant",
              note: "Proprietor, Head teacher, Administrator and Accountant.",
              checked: prefs.assistantEnabled,
            },
            {
              name: "assistantShareNames",
              label: "Send student and staff names to the provider",
              note: status.deidentified
                ? "No effect while the provider is de-identified only. Questions are sent as typed."
                : "Off (recommended): the provider sees references such as [P1]. Questions are sent as typed.",
              checked: prefs.assistantShareNames,
            },
          ]}
        />
      </SettingRow>
      <SettingRow title="What is sent">
        <div className="space-y-2 text-sm text-ink-2">
          <p>
            Questions and the figures needed (such as fee balances, attendance or results) go to
            EduBridge&apos;s AI provider{status.platform ? ` (${status.provider})` : ""}. Nothing is sent
            until you turn this on.
          </p>
          {status.deidentified ? (
            <p>
              This provider is not approved for identifiable data: names, admission numbers, contact details
              and the school&apos;s name are never sent, whatever you choose above.
            </p>
          ) : (
            <p>The provider works for EduBridge under terms reviewed for data protection.</p>
          )}
          <p>Each person is shown only what they can already see.</p>
        </div>
      </SettingRow>
      <SettingRow title="Used this month">
        <Facts
          items={[
            {
              term: "Tokens",
              detail: `${usage.tokens.toLocaleString("en-GH")} of ${usage.allowance.toLocaleString("en-GH")}`,
            },
            { term: "Questions", detail: usage.requests },
            ...(usage.blocked ? [{ term: "Stopped by a limit", detail: usage.blocked }] : []),
          ]}
        />
      </SettingRow>
    </SettingRows>
  );
}

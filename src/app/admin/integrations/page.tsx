import type { Metadata } from "next";
import { StatusText } from "@/components/ui/badge";
import { DescriptionList, Facts, PageHeader, Section, SettingRow, SettingRows } from "@/components/ui/layout";
import { Tabs } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { db } from "@/server/db/client";
import { getAiAdmin } from "@/server/ai/admin";
import { getIntegrations } from "@/server/platform/integrations";
import { AI_PROVIDERS } from "@/lib/ai-providers";
import { formatDateTime } from "@/lib/format";
import { requirePlatformAdmin } from "@/web/auth";
import {
  removeAiKeyAction,
  rotateSigningKeyAction,
  saveAiKeyAction,
  saveAiLimitsAction,
  saveAiSettingsAction,
} from "./actions";
import {
  AiLimitsForm,
  AiSettingsForm,
  ApiKeyForm,
  RemoveKeyDialog,
  RotateKeyDialog,
} from "./integration-forms";

export const metadata: Metadata = { title: "Integrations" };

const VIEWS = [
  { id: "ai", label: "AI" },
  { id: "records", label: "Learner records" },
  { id: "payments", label: "Mobile Money" },
  { id: "changes", label: "Changes" },
] as const;

const when = (d: Date) => formatDateTime(d, "Africa/Accra");

/** Platform-managed integrations: the AI gateway, record signing keys and Paystack's status. */
export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string }>;
}) {
  const [user, search] = await Promise.all([requirePlatformAdmin(), searchParams]);
  const current = VIEWS.find((v) => v.id === search.view)?.id ?? "ai";
  const [view, ai] = await Promise.all([getIntegrations(db(), user.id), getAiAdmin(db(), user.id)]);
  const { paystack } = view;
  const info = AI_PROVIDERS[ai.config.provider];
  return (
    <div className="space-y-6">
      <PageHeader title="Integrations" description="Secrets are encrypted and never shown after saving." />

      <Tabs
        label="Integrations"
        current={current}
        tabs={VIEWS.map((v) => ({
          ...v,
          href: v.id === "ai" ? "/admin/integrations" : `/admin/integrations?view=${v.id}`,
        }))}
      />

      {current === "ai" && (
        <>
          <Section
            title="AI"
            description="Free and local providers get de-identified data only. A paid provider needs the founder's approval and a data-protection review first (D-R5-6, D-R5-7)."
          >
            <DescriptionList
              items={[
                {
                  term: "Status",
                  detail: (
                    <StatusText tone={ai.config.enabled && ai.config.configured ? "positive" : "neutral"}>
                      {!ai.config.enabled
                        ? "Off for the platform"
                        : ai.config.configured
                          ? "On"
                          : "On, but provider not set up"}
                    </StatusText>
                  ),
                },
                {
                  term: "Provider",
                  detail: `${info.label}${ai.config.provider === "none" ? "" : ` · ${ai.config.model || "no model chosen"}`}`,
                },
                {
                  term: "Data sent",
                  detail: ai.config.identifiableApproved
                    ? "Identifiable data approved; each school chooses about names"
                    : "De-identified: no names, admission numbers, contact details or school name",
                },
                {
                  term: "API key",
                  detail: !info.needsKey
                    ? "Not needed"
                    : ai.key.source === "platform"
                      ? `Saved, ending …${ai.key.hint}${ai.key.updatedBy ? `, by ${ai.key.updatedBy}` : ""}${ai.key.updatedAt ? ` on ${when(ai.key.updatedAt)}` : ""}`
                      : ai.key.source === "environment"
                        ? "From the server's environment"
                        : "Not set",
                },
                {
                  term: "This month",
                  detail: `${ai.usage.platformTokens.toLocaleString("en-GH")} of ${ai.config.limits.platformMonthlyTokens.toLocaleString("en-GH")} tokens, every school together`,
                },
              ]}
            />
          </Section>
          <SettingRows>
            <SettingRow title="AI settings">
              <AiSettingsForm
                action={saveAiSettingsAction}
                config={{
                  enabled: ai.config.enabled,
                  provider: ai.config.provider,
                  model: ai.config.model,
                  baseUrl: ai.config.baseUrl,
                  identifiableApproved: ai.config.identifiableApproved,
                  tasks: ai.config.tasks,
                }}
              />
            </SettingRow>
            {info.needsKey && (
              <SettingRow title="API key" description={info.label}>
                <div className="space-y-3">
                  <ApiKeyForm
                    action={saveAiKeyAction.bind(null, ai.config.provider)}
                    hasKey={ai.key.source === "platform"}
                    provider={info.label}
                  />
                  {ai.key.source === "platform" && (
                    <RemoveKeyDialog
                      action={removeAiKeyAction.bind(null, ai.config.provider)}
                      provider={info.label}
                    />
                  )}
                </div>
              </SettingRow>
            )}
            <SettingRow
              title="AI limits"
              description="Checked before every AI call. Set a school's own allowance on its page. People are told when a limit resets."
            >
              <AiLimitsForm action={saveAiLimitsAction} limits={ai.config.limits} />
            </SettingRow>
          </SettingRows>
          {ai.usage.bySchool.length > 0 && (
            <Section title="AI use this month" description="By school.">
              <TableFrame>
                <Table>
                  <caption className="sr-only">AI use this month by school</caption>
                  <THead>
                    <tr>
                      <TH>School</TH>
                      <TH className="text-right">Tokens</TH>
                      <TH className="text-right">Requests</TH>
                      <TH className="text-right">Stopped by a limit</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {ai.usage.bySchool.map((s) => (
                      <TR key={s.tenantId}>
                        <TD className="font-medium text-ink">{s.name}</TD>
                        <TD className="text-right tabular-nums">{s.tokens.toLocaleString("en-GH")}</TD>
                        <TD className="text-right tabular-nums">{s.requests}</TD>
                        <TD className="text-right tabular-nums">{s.blocked}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableFrame>
            </Section>
          )}
        </>
      )}

      {current === "records" && (
        <Section
          title="Learner record signing"
          description="Sign official learner records (Transfer Passport). Retired keys still verify old records. Public keys: /api/v1/passport/keys."
        >
          {!view.signingReady && (
            <p className="max-w-2xl text-sm text-ink-2">
              No production key yet. Development uses its own key; production issues no records until one is
              created here.
            </p>
          )}
          {view.signingKeys.length > 0 && (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Key</TH>
                    <TH>Status</TH>
                    <TH className="hidden sm:table-cell">Created</TH>
                    <TH className="hidden sm:table-cell">Retired</TH>
                  </tr>
                </THead>
                <TBody>
                  {view.signingKeys.map((k) => (
                    <TR key={k.keyId}>
                      <TD className="font-mono text-sm text-ink">{k.keyId}</TD>
                      <TD>
                        <StatusText tone={k.status === "active" ? "positive" : "neutral"}>
                          {k.status === "active" ? "Signs new records" : "Retired (verifies only)"}
                        </StatusText>
                      </TD>
                      <TD className="hidden whitespace-nowrap sm:table-cell">
                        {when(k.createdAt)}
                        {k.createdBy ? ` · ${k.createdBy}` : ""}
                      </TD>
                      <TD className="hidden whitespace-nowrap sm:table-cell">
                        {k.retiredAt ? when(k.retiredAt) : "—"}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
          <RotateKeyDialog action={rotateSigningKeyAction} first={view.signingKeys.length === 0} />
        </Section>
      )}

      {current === "payments" && (
        <Section
          title="Paystack (Mobile Money)"
          description="From the server's environment. Live payments stay off until PAYSTACK_ALLOW_LIVE=true is set with the founder's approval."
        >
          <Facts
            items={[
              { term: "Test key", detail: paystack.testKeySet ? "Set" : "Not set" },
              { term: "Live key", detail: paystack.liveKeySet ? "Set" : "Not set" },
              { term: "Live payments", detail: paystack.liveAllowed ? "Allowed" : "Not allowed" },
            ]}
          />
        </Section>
      )}

      {current === "changes" && (
        <Section title="Changes" description="Last 30.">
          {view.events.length === 0 ? (
            <p className="text-sm text-ink-3">None yet.</p>
          ) : (
            <ul className="divide-y divide-line border-y border-line text-sm">
              {view.events.map((e, i) => (
                <li key={i} className="flex justify-between gap-3 py-2">
                  <span className="text-ink">
                    {((s: string) => s.charAt(0).toUpperCase() + s.slice(1))(e.action.replace(/[._]/g, " "))}
                    {typeof e.metadata.keyId === "string" ? ` (${e.metadata.keyId})` : ""}
                  </span>
                  <span className="text-ink-3">
                    {e.by ?? "System"} · {when(e.at)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}
    </div>
  );
}

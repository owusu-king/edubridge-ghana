import { StatusText } from "@/components/ui/badge";
import { Section } from "@/components/ui/layout";
import { formatDateTime } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import type { TenantContext } from "@/server/tenancy/service";
import { db } from "@/server/db/client";
import { listStudentMessages } from "@/server/messages/history";

const KINDS = {
  fee_reminder: "Fee reminder",
  payment_receipt: "Payment receipt",
  absence_alert: "Absence alert",
  fees_billed: "Fees billed",
  portal_invitation: "Parent view invitation",
} as const;

/** The Messages tab of a student: the SMS sent to their family, newest first. */
export async function MessagesTab({ ctx, studentId }: { ctx: TenantContext; studentId: string }) {
  const messages = await listStudentMessages(db(), ctx, studentId);
  return (
    <Section title="Messages to the family">
      {messages.length === 0 ? (
        <p className="text-base text-ink-3">None yet.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
          {messages.map((m, i) => (
            <li key={i} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-base text-ink">{KINDS[m.kind]}</p>
                <p className="text-sm text-ink-3">
                  {formatPhone(m.recipient)} · {formatDateTime(m.queuedAt, ctx.tenant.timezone)}
                </p>
              </div>
              <StatusText
                tone={m.state === "sent" ? "positive" : m.state === "failed" ? "critical" : "neutral"}
              >
                {m.state === "sent" ? "Delivered" : m.state === "failed" ? "Not delivered" : "Sending"}
              </StatusText>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

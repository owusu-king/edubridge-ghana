import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Megaphone } from "lucide-react";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { getSchoolBilling } from "@/server/billing/subscriptions";
import { db } from "@/server/db/client";
import {
  listAnnouncements,
  listAudiences,
  listScheduledAnnouncements,
} from "@/server/messages/announcements";
import { formatDateTime } from "@/lib/format";
import { GroupHeader } from "@/components/shell/group-header";
import { RowActionMenu } from "@/components/ui/row-menu";
import { requireTenant } from "@/web/auth";
import { cancelScheduledAction, postAnnouncementAction } from "./actions";
import { NewAnnouncementDialog } from "./announcement-dialog";
import { draftAnnouncementAction } from "../drafting-actions";
import { draftingAvailability } from "@/server/drafting/service";

export const metadata: Metadata = { title: "Announcements" };

export default async function AnnouncementsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "communication.send")) notFound();
  const [list, scheduled, audiences, billing, drafting] = await Promise.all([
    listAnnouncements(db(), ctx),
    listScheduledAnnouncements(db(), ctx),
    listAudiences(db(), ctx),
    allowed(ctx, "plan.view") ? getSchoolBilling(db(), ctx) : null,
    draftingAvailability(db(), ctx, "announcements"),
  ]);
  const dialog = (
    <NewAnnouncementDialog
      currency={ctx.tenant.currencyCode}
      schoolName={ctx.tenant.name}
      smsLink={`${(process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "")}/p`}
      action={postAnnouncementAction.bind(null, ctx.tenant.slug)}
      audiences={audiences.map((a) => ({
        value: `${a.audience}:${a.id ?? ""}`,
        label: a.label,
        families: a.families,
        withPush: a.withPush,
      }))}
      smsPricePesewas={billing?.plan.smsPricePesewas ?? null}
      smsPaused={ctx.billing.state === "limited"}
      drafting={drafting ? { ...drafting, draft: draftAnnouncementAction.bind(null, ctx.tenant.slug) } : null}
    />
  );

  return (
    <div className="space-y-6">
      <GroupHeader group="Communication" slug={ctx.tenant.slug} access={ctx} />
      {(list.length > 0 || scheduled.length > 0) && (
        <PageBar actions={dialog}>
          {list.length > 0 && (
            <p className="text-sm text-ink-3">
              {list.length} {list.length === 1 ? "announcement" : "announcements"}
            </p>
          )}
        </PageBar>
      )}
      {scheduled.length > 0 && (
        <Section title="Scheduled" description="Posted at the time shown, with notifications and SMS.">
          <ul aria-label="Scheduled announcements" className="divide-y divide-line border-y border-line">
            {scheduled.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-base font-medium text-ink">{a.title}</p>
                  <p className="text-sm text-ink-3">
                    {formatDateTime(a.sendAt, ctx.tenant.timezone)} · {a.audienceLabel}
                    {a.sms ? " · with SMS" : ""} · by {a.by}
                  </p>
                </div>
                <RowActionMenu
                  label={`More actions for ${a.title}`}
                  items={[
                    {
                      label: "Cancel this announcement",
                      danger: true,
                      action: cancelScheduledAction.bind(null, ctx.tenant.slug, a.id),
                    },
                  ]}
                />
              </li>
            ))}
          </ul>
        </Section>
      )}
      {list.length === 0 ? (
        <EmptyState
          icon={<Megaphone />}
          title="No announcements yet"
          description="Tell families about events, closures or reminders."
          action={scheduled.length ? undefined : dialog}
        />
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface">
          {list.map((a) => (
            <li key={a.id} className="space-y-1.5 px-5 py-4">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                <h2 className="text-md font-semibold text-ink">{a.title}</h2>
                <p className="text-sm text-ink-3">{formatDateTime(a.createdAt, ctx.tenant.timezone)}</p>
              </div>
              <p className="max-w-3xl text-base whitespace-pre-line text-ink-2">{a.body}</p>
              <p className="text-sm text-ink-3">
                {a.audienceLabel} · by {a.by} · read by {a.reads} {a.reads === 1 ? "family" : "families"}
                {a.pushCount ? ` · notified ${a.pushCount} ` : ""}
                {a.smsCount ? ` · SMS to ${a.smsCount}` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

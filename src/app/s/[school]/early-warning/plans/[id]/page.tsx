import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { DescriptionList, PageHeader, Section } from "@/components/ui/layout";
import { db } from "@/server/db/client";
import { getSupportPlan } from "@/server/early-warning/plans";
import { RULE_LABELS, type EarlyWarningRule } from "@/lib/early-warning";
import { formatCalendarDate, formatDateTime, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { addPlanUpdateAction, closePlanAction } from "../../actions";
import { ClosePlanMenu, PlanUpdateDialog } from "../../controls";

export const metadata: Metadata = { title: "Early warning · Support plan" };

/** One support plan (EWS-03): what it is for, what was decided, and everything added since. */
export default async function SupportPlanPage({
  params,
}: {
  params: Promise<{ school: string; id: string }>;
}) {
  const { school, id } = await params;
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "early_warning.view")) notFound();
  const slug = ctx.tenant.slug;
  const plan = await getSupportPlan(db(), ctx, id);
  if (!plan) notFound();
  const tz = ctx.tenant.timezone;
  return (
    <div className="space-y-6">
      <PageHeader
        level={2}
        back={{ href: schoolPath(slug, "early-warning/plans"), label: "Support plans" }}
        title={`Support plan for ${plan.student.name}`}
        status={
          plan.closed ? <Badge>Closed</Badge> : plan.overdue ? <Badge tone="caution">Overdue</Badge> : null
        }
        description={`${plan.student.className} · Opened by ${plan.openedBy}, ${formatDateTime(plan.openedAt, tz)}`}
        actions={
          plan.canChange && (
            <>
              <PlanUpdateDialog action={addPlanUpdateAction.bind(null, slug, plan.id)} today={todayIn(tz)} />
              <ClosePlanMenu name={plan.student.name} action={closePlanAction.bind(null, slug, plan.id)} />
            </>
          )
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Section title="The plan">
          <DescriptionList
            items={[
              { term: "Goal", detail: plan.goal },
              {
                term: "What will be done",
                detail: <span className="whitespace-pre-line">{plan.actions}</span>,
              },
              { term: "Who is responsible", detail: plan.responsible },
              ...(plan.closed ? [] : [{ term: "Review on", detail: formatCalendarDate(plan.reviewOn) }]),
              ...(plan.closed
                ? [
                    {
                      term: "Outcome",
                      detail: `${plan.outcome} (closed by ${plan.closedBy ?? "someone"}, ${formatDateTime(plan.closedAt!, tz)})`,
                    },
                  ]
                : []),
            ]}
          />
        </Section>

        <Section title="History">
          <ol className="divide-y divide-line border-y border-line">
            {plan.reasons.map((r) => (
              <li key={`r-${r.at.toISOString()}`} className="space-y-1 py-3">
                <p className="text-sm text-ink-3">
                  {formatDateTime(r.at, tz)} · {r.by} · review of “{RULE_LABELS[r.rule as EarlyWarningRule]}”
                </p>
                <p className="text-base text-ink">{r.reason}</p>
              </li>
            ))}
            <li className="space-y-1 py-3">
              <p className="text-sm text-ink-3">
                {formatDateTime(plan.openedAt, tz)} · {plan.openedBy}
              </p>
              <p className="text-base text-ink">Plan opened.</p>
            </li>
            {plan.updates.map((u) => (
              <li key={u.id} className="space-y-1 py-3">
                <p className="text-sm text-ink-3">
                  {formatDateTime(u.at, tz)} · {u.by}
                  {u.reviewOn ? ` · next review ${formatCalendarDate(u.reviewOn)}` : ""}
                </p>
                <p className="text-base whitespace-pre-line text-ink">{u.note}</p>
              </li>
            ))}
          </ol>
        </Section>
      </div>
    </div>
  );
}

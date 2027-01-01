import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarDays, LifeBuoy } from "lucide-react";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { db } from "@/server/db/client";
import { getEarlyWarning, type Indicator } from "@/server/early-warning/indicators";
import { OUTCOME_LABELS, RULE_LABELS } from "@/lib/early-warning";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { openPlanAction, reviewIndicatorAction } from "./actions";
import { OpenPlanDialog, ReviewIndicatorDialog } from "./controls";

export const metadata: Metadata = { title: "Early warning" };

/**
 * Early-warning indicators (R5-3, EWS-01, EWS-02): what this term's records show for the classes the person looks
 * after, each with its evidence, for the class teacher or Head teacher to review.
 */
export default async function EarlyWarningPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "early_warning.view")) notFound();
  const slug = ctx.tenant.slug;
  const ew = await getEarlyWarning(db(), ctx);
  if (!ew.term)
    return (
      <EmptyState
        icon={<CalendarDays />}
        title="No current term"
        description="Set the current term in Settings, Calendar first."
      />
    );
  const reviewed = ew.indicators.filter((i) => i.review);
  // Those waiting too long come first.
  const toReview = ew.indicators
    .filter((i) => !i.review)
    .sort((a, b) => Number(b.waiting) - Number(a.waiting));
  const referrals = ew.seesAll && ew.canReview ? ew.referrals.filter((r) => !r.planOpened) : [];
  const tz = ctx.tenant.timezone;
  // Teachers refer to the Head teacher; academic leads act themselves.
  const canRefer = !ew.seesAll;
  const base = schoolPath(slug, "early-warning");
  const views = [
    { id: "review", label: "To review", href: base, count: toReview.length },
    // Offered to those who receive them, even when there are none, so an emptied list does not move the page.
    ...(ew.seesAll && ew.canReview
      ? [{ id: "referred", label: "Referred to you", href: `${base}?view=referred`, count: referrals.length }]
      : []),
    { id: "reviewed", label: "Reviewed", href: `${base}?view=reviewed`, count: reviewed.length },
  ];
  const view = views.find((v) => v.id === search.view)?.id ?? "review";

  return (
    <div className="space-y-6">
      <PageBar>
        <Views label="Indicators" views={views} current={view} />
        <p className="text-sm text-ink-3">{ew.term.label}</p>
      </PageBar>

      {view === "referred" ? (
        referrals.length === 0 ? (
          <EmptyState
            icon={<LifeBuoy />}
            title="Nothing referred to you"
            description="Teachers can refer a student when they review."
          />
        ) : (
          <Rows label="Referred to you">
            {referrals.map((r) => (
              <Row
                key={r.reviewId}
                student={r.student}
                href={schoolPath(slug, `students/${r.student.id}`)}
                title={RULE_LABELS[r.rule]}
                action={
                  <OpenPlanDialog
                    action={openPlanAction.bind(null, slug, r.student.id)}
                    studentName={r.student.name}
                    today={ew.today}
                  />
                }
              >
                <p className="text-base text-ink-2">{r.reason}</p>
                <p className="text-sm text-ink-3">
                  {r.by}, {formatCalendarDate(todayIn(tz, r.at))}
                </p>
              </Row>
            ))}
          </Rows>
        )
      ) : view === "reviewed" ? (
        reviewed.length === 0 ? (
          <EmptyState
            icon={<LifeBuoy />}
            title="Nothing reviewed this term"
            description="Start with the students under To review."
          />
        ) : (
          <Rows label="Reviewed this term">
            {reviewed.map((i) => (
              <Row
                key={i.key}
                student={i.student}
                href={schoolPath(slug, `students/${i.student.id}`)}
                title={RULE_LABELS[i.rule]}
              >
                <Evidence indicator={i} />
                <p className="text-sm text-ink-2">
                  <span className="font-medium text-ink">{OUTCOME_LABELS[i.review!.outcome]}</span>, by{" "}
                  {i.review!.by}, {formatCalendarDate(todayIn(tz, i.review!.at))}: {i.review!.reason}
                  {i.review!.supportPlanId && (
                    <>
                      {" "}
                      <Link
                        href={schoolPath(slug, `early-warning/plans/${i.review!.supportPlanId}`) as Route}
                        className="text-accent hover:underline"
                      >
                        See the plan
                      </Link>
                    </>
                  )}
                </p>
              </Row>
            ))}
          </Rows>
        )
      ) : toReview.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy />}
          title="Nothing to review"
          description="No student meets a rule today."
        />
      ) : (
        <Rows label="To review">
          {toReview.map((i) => (
            <Row
              key={i.key}
              student={i.student}
              href={schoolPath(slug, `students/${i.student.id}`)}
              title={RULE_LABELS[i.rule]}
              action={
                ew.canReview && (
                  <ReviewIndicatorDialog
                    action={reviewIndicatorAction.bind(null, slug, i.key)}
                    summary={`${i.student.name}: ${RULE_LABELS[i.rule].toLowerCase()}`}
                    today={ew.today}
                    canRefer={canRefer}
                  />
                )
              }
            >
              <Evidence indicator={i} />
            </Row>
          ))}
        </Rows>
      )}
    </div>
  );
}

function Rows({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ul
      aria-label={label}
      className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card"
    >
      {children}
    </ul>
  );
}

/** A student, what the records show, and what can be done; stacked on a phone. */
function Row({
  student,
  href,
  title,
  action,
  children,
}: {
  student: { name: string; className: string | null };
  href: Route;
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="grid gap-x-6 gap-y-2 px-5 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto] lg:grid-cols-[14rem_minmax(0,1fr)_auto]">
      <div className="min-w-0 max-lg:sm:col-span-2">
        <Link href={href} className="font-medium text-ink hover:text-accent hover:underline">
          {student.name}
        </Link>
        <span className="block text-sm text-ink-3">{student.className}</span>
      </div>
      <div className="min-w-0 space-y-0.5">
        <p className="text-base font-medium text-ink">{title}</p>
        {children}
      </div>
      {action && <div className="sm:justify-self-end">{action}</div>}
    </li>
  );
}

function Evidence({ indicator }: { indicator: Indicator }) {
  return (
    <p className="text-sm text-ink-3">
      {indicator.evidence.filter(Boolean).join(" · ")} ·{" "}
      {/* One waiting too long is amber: it should have been looked at by now. */}
      <span className={indicator.waiting ? "whitespace-nowrap text-caution" : "whitespace-nowrap"}>
        {indicator.waiting ? "waiting since" : "raised"} {formatCalendarDate(indicator.raisedOn)}
      </span>
    </p>
  );
}

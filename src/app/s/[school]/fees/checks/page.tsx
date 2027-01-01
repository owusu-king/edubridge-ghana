import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, Check } from "lucide-react";
import { ScopePicker } from "@/components/overview/scope-picker";
import { Badge } from "@/components/ui/badge";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listFinanceChecks, termCheckedToday, type FinanceFlag } from "@/server/forecasting/checks";
import { FINANCE_CHECK_LABELS, FINANCE_CHECK_RULES } from "@/lib/finance-checks";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { chooseTerm } from "@/web/terms";
import { reviewFinanceCheckAction } from "../finance-actions";
import { CheckReviewDialog } from "./check-review-dialog";

export const metadata: Metadata = { title: "Fees · Checks" };

/**
 * Flags listed per rule, those waiting for a review first. A school that records receipts after hours can have
 * thousands of flags in a term; listing them all made a page of 10 MB at 2,000 students (audit, 2026-11-19).
 */
const FLAGS_SHOWN = 50;

/**
 * Finance checks (R5-2, FCT-02): every rule, run over the chosen term and the holiday after it, with what it found and
 * links to the records. Opens on the term that includes today. The Proprietor or Accountant reviews each flag once with
 * a note, which is kept.
 */
export default async function FinanceChecksPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ term?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "fees.view")) notFound();
  if (!allowed(ctx, "finance_checks.review")) notFound();
  const slug = ctx.tenant.slug;
  const { terms, term } = await chooseTerm(
    ctx,
    search.term ?? (await termCheckedToday(db(), ctx)) ?? undefined,
  );
  const checks = term ? await listFinanceChecks(db(), ctx, term.id) : null;
  if (!term || !checks)
    return (
      <Section title="Finance checks">
        <EmptyState
          icon={<CalendarDays />}
          title="No terms yet"
          description="Set up terms in Settings, Calendar first."
        />
      </Section>
    );
  const waiting = checks.flags.filter((f) => f.reviewable && !f.review).length;

  const { label, from, endsOn, to } = checks.term;
  const days =
    to < from
      ? `${label}, starts on ${formatCalendarDate(from)}.`
      : `${formatCalendarDate(from)} to ${formatCalendarDate(to)}${to > endsOn ? ", with the holiday after the term" : ""}.`;

  const rules = FINANCE_CHECK_RULES.filter(
    (rule) => rule !== "period_reopened" || ctx.campusIds === null,
  ).map((rule) => {
    const flags = checks.flags.filter((f) => f.rule === rule);
    const unreviewed = flags.filter((f) => !f.review);
    return {
      rule,
      ...FINANCE_CHECK_LABELS[rule],
      total: flags.length,
      open: unreviewed.length,
      shown: [...unreviewed, ...flags.filter((f) => f.review)].slice(0, FLAGS_SHOWN),
    };
  });
  // Those with something to look at first, then those already reviewed; the clean ones share one short list.
  const found = rules.filter((r) => r.total > 0).sort((a, b) => Number(b.open > 0) - Number(a.open > 0));
  const clean = rules.filter((r) => r.total === 0);

  return (
    <div className="space-y-6">
      {terms.length > 1 && (
        <PageBar>
          <ScopePicker
            action={schoolPath(slug, "fees/checks")}
            terms={terms}
            termId={term.id}
            campuses={[]}
            campusId={null}
          />
        </PageBar>
      )}
      <Section
        plain
        title="Finance checks"
        description={`${days} ${waiting === 0 ? "Nothing to review." : `${waiting} to review.`}`}
        help="A flag is worth a look, not an accusation."
      >
        <div className="space-y-6">
          {found.map((r) => (
            <Section
              level={3}
              key={r.rule}
              title={r.title}
              help={r.why}
              aside={
                r.open > 0 ? (
                  <Badge tone="caution">{r.open} to look at</Badge>
                ) : (
                  <Badge>{r.total} reviewed</Badge>
                )
              }
            >
              <ul className="divide-y divide-line border-y border-line">
                {r.shown.map((flag) => (
                  <FlagRow
                    key={flag.key}
                    flag={flag}
                    slug={slug}
                    termId={term.id}
                    timeZone={ctx.tenant.timezone}
                  />
                ))}
              </ul>
              {r.total > r.shown.length && (
                <p className="text-sm text-ink-3">
                  Showing {r.shown.length} of {r.total.toLocaleString("en-GB")}, unreviewed first.
                </p>
              )}
            </Section>
          ))}
          {clean.length > 0 && (
            <Section level={3} title="Nothing found">
              <ul className="divide-y divide-line border-y border-line">
                {clean.map((r) => (
                  <li key={r.rule} className="flex gap-3 py-3">
                    <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-positive" />
                    <p className="min-w-0 text-base text-ink">{r.title}</p>
                  </li>
                ))}
              </ul>
            </Section>
          )}
        </div>
      </Section>
    </div>
  );
}

function FlagRow({
  flag,
  slug,
  termId,
  timeZone,
}: {
  flag: FinanceFlag;
  slug: string;
  termId: string;
  timeZone: string;
}) {
  // A record the sentence already names is its link, rather than the same words again below.
  const named = flag.links.find((l) => flag.summary.includes(l.label));
  const at = named ? flag.summary.indexOf(named.label) : 0;
  return (
    <li className="grid gap-3 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start">
      <div className="min-w-0 space-y-1">
        <p className="text-base text-ink">
          {named ? (
            <>
              {flag.summary.slice(0, at)}
              <Link
                href={schoolPath(slug, named.path) as Route}
                className="text-accent underline-offset-2 hover:underline"
              >
                {named.label}
              </Link>
              {flag.summary.slice(at + named.label.length)}
            </>
          ) : (
            flag.summary
          )}
        </p>
        <p className="flex flex-wrap gap-x-3 gap-y-1 text-sm empty:hidden">
          {flag.links
            .filter((l) => l !== named)
            .map((l) => (
              <Link
                key={l.path + l.label}
                href={schoolPath(slug, l.path) as Route}
                className="text-accent hover:underline"
              >
                {l.label}
              </Link>
            ))}
        </p>
        {flag.review && (
          <p className="text-sm text-ink-2">
            <span className="font-medium text-ink">Reviewed</span> by {flag.review.by},{" "}
            {formatDateTime(flag.review.at, timeZone)}: {flag.review.note}
          </p>
        )}
      </div>
      <div className="sm:justify-self-end">
        {flag.review ? (
          <Badge tone="positive">Reviewed</Badge>
        ) : flag.reviewable ? (
          <CheckReviewDialog
            action={reviewFinanceCheckAction.bind(null, slug, termId, flag.key)}
            summary={flag.summary}
          />
        ) : (
          <p className="max-w-48 text-sm text-ink-3">Reviewed under Mobile Money.</p>
        )}
      </div>
    </li>
  );
}

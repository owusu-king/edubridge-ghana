import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FileDown } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { FilterDate, FilterForm, FilterSelect } from "@/components/ui/filters";
import { PageBar, Section } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { narrowToCampus } from "@/server/fees/access";
import { METHOD_LABELS } from "@/server/fees/payments";
import {
  getBalanceReport,
  getBilledByCategory,
  getCollectionReport,
  GROUPINGS,
  type Grouping,
} from "@/server/fees/reports";
import { FEE_CATEGORY_LABELS, listFeeTerms, type FeeCategory } from "@/server/fees/structure";
import { addDays } from "@/lib/attendance";
import { AGE_BUCKETS } from "@/lib/dashboard";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Fees · Reports" };

const GROUP_LABELS: Record<Grouping, string> = { class: "Class", level: "Level", campus: "Campus" };
const VIEWS = ["owed", "collected", "billed"] as const;
type View = (typeof VIEWS)[number];
const isDate = (v?: string) => Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v));

/**
 * Finance reports (FIN-13, FIN-14): what is owed and for how long, and what came in, by class, level or
 * campus; and what a term billed by category. One report at a time, each with its own filters. Totals reconcile with Fees,
 * Owing and the Overview.
 */
export default async function FeeReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{
    view?: string;
    by?: string;
    from?: string;
    to?: string;
    term?: string;
    campus?: string;
  }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx: full } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(full, "fees.view")) notFound();
  const showMoney = moneyFormatter(full.tenant.currencyCode);
  // Nothing in a column of many is a dash, so the amounts stand out.
  const amount = (minor: number) => (minor === 0 ? <span className="text-ink-3">—</span> : showMoney(minor));
  const slug = full.tenant.slug;
  const campuses = (await listCampuses(db(), full)).filter((c) => c.status === "active");
  // One campus (OVR-01): the same scope as a member of that campus, so totals match the overview.
  const ctx = narrowToCampus(full, campuses.length > 1 ? search.campus : null);
  const campusId = ctx === full ? null : search.campus!;
  const by: Grouping = (GROUPINGS as readonly string[]).includes(search.by ?? "")
    ? (search.by as Grouping)
    : "class";
  // Links from the overview name a period (collected) or a term (billed) rather than a view.
  const view: View = (VIEWS as readonly string[]).includes(search.view ?? "")
    ? (search.view as View)
    : search.from || search.to
      ? "collected"
      : search.term
        ? "billed"
        : "owed";
  const today = todayIn(ctx.tenant.timezone);
  const to = isDate(search.to) ? search.to! : today;
  const from = isDate(search.from) ? search.from! : addDays(to, -30);
  const terms = await listFeeTerms(db(), ctx);
  const termId =
    terms.find((t) => t.id === search.term)?.id ?? terms.find((t) => t.isCurrent)?.id ?? terms[0]?.id;
  const [balances, collections, categories] = await Promise.all([
    view === "owed" ? getBalanceReport(db(), ctx, by) : null,
    view === "collected" ? getCollectionReport(db(), ctx, by, { from, to }).catch(() => null) : null,
    view === "billed" && termId ? getBilledByCategory(db(), ctx, termId) : [],
  ]);
  const methods = collections ? Object.keys(collections.total.byMethod) : [];
  const query = (extra: Record<string, string>) =>
    `?${new URLSearchParams({ by, from, to, ...(termId ? { term: termId } : {}), ...(campusId ? { campus: campusId } : {}), ...extra }).toString()}`;
  // Moving between reports keeps the grouping and campus; the dates and the term belong to one report each.
  const viewHref = (id: View) =>
    `${schoolPath(slug, "fees/reports")}?${new URLSearchParams({ view: id, ...(by !== "class" ? { by } : {}), ...(campusId ? { campus: campusId } : {}) }).toString()}`;
  const csv = (report: string) => `${schoolPath(slug, "fees/reports/export")}${query({ report })}`;

  return (
    <div className="space-y-6">
      <PageBar>
        <Views
          label="Fee reports"
          current={view}
          views={[
            { id: "owed", label: "Owed", href: viewHref("owed") },
            { id: "collected", label: "Collected", href: viewHref("collected") },
            { id: "billed", label: "Billed", href: viewHref("billed") },
          ]}
        />
        <FilterForm action={schoolPath(slug, "fees/reports")} label="Report options">
          <input type="hidden" name="view" value={view} />
          {view !== "billed" && (
            <FilterSelect name="by" label="Group by" value={by}>
              {GROUPINGS.map((g) => (
                <option key={g} value={g}>
                  By {GROUP_LABELS[g].toLowerCase()}
                </option>
              ))}
            </FilterSelect>
          )}
          {view === "billed" && termId && (
            <FilterSelect name="term" label="Term" value={termId} className="max-sm:basis-full sm:min-w-52">
              {terms.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}, {t.yearName}
                </option>
              ))}
            </FilterSelect>
          )}
          {campuses.length > 1 && (
            <FilterSelect name="campus" label="Campus" value={campusId ?? ""}>
              <option value="">All campuses</option>
              {campuses.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </FilterSelect>
          )}
          {view === "collected" && (
            <>
              <FilterDate name="from" label="From" showLabel value={from} />
              <FilterDate name="to" label="To" showLabel value={to} />
            </>
          )}
        </FilterForm>
      </PageBar>

      {balances && (
        <Section
          title={`Owed today by ${GROUP_LABELS[by].toLowerCase()}`}
          description="As of today, aged from the oldest unpaid charge. By current class."
          aside={
            <Link
              href={csv("balances") as Route}
              className={buttonStyles("secondary", "sm")}
              aria-label="Download owed today as CSV"
            >
              <FileDown aria-hidden="true" className="size-4" />
              CSV
            </Link>
          }
        >
          <TableFrame>
            <Table>
              <THead>
                <tr>
                  <TH>{GROUP_LABELS[by]}</TH>
                  <TH numeric>Students owing</TH>
                  <TH numeric>Owed</TH>
                  {AGE_BUCKETS.map((b) => (
                    <TH key={b.label} numeric>
                      {b.label}
                    </TH>
                  ))}
                  <TH numeric>In credit</TH>
                </tr>
              </THead>
              <TBody>
                {[...balances.groups, balances.total].map((g) => (
                  <TR key={g.group}>
                    <TD className={g.group === "total" ? "font-semibold text-ink" : "text-ink"}>{g.label}</TD>
                    <TD numeric>
                      {g.owing} of {g.students}
                    </TD>
                    <TD numeric className={g.group === "total" ? "font-semibold" : undefined}>
                      {showMoney(g.owedPesewas)}
                    </TD>
                    {g.buckets.map((v, i) => (
                      <TD key={i} numeric>
                        {amount(v)}
                      </TD>
                    ))}
                    <TD numeric>{amount(g.creditPesewas)}</TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        </Section>
      )}

      {view === "collected" && (
        <Section
          title={`Collected by ${GROUP_LABELS[by].toLowerCase()}`}
          description={`${formatCalendarDate(from)} to ${formatCalendarDate(to)}, without voided receipts. By class on the payment date.`}
          aside={
            collections && (
              <Link
                href={csv("collections") as Route}
                className={buttonStyles("secondary", "sm")}
                aria-label="Download collections as CSV"
              >
                <FileDown aria-hidden="true" className="size-4" />
                CSV
              </Link>
            )
          }
        >
          {!collections ? (
            <p className="text-sm text-critical">Choose up to a year, start before end.</p>
          ) : collections.groups.length === 0 ? (
            <p className="text-base text-ink-2">Nothing received.</p>
          ) : (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>{GROUP_LABELS[by]}</TH>
                    <TH numeric>Receipts</TH>
                    {methods.map((m) => (
                      <TH key={m} numeric>
                        {METHOD_LABELS[m as keyof typeof METHOD_LABELS] ?? m}
                      </TH>
                    ))}
                    <TH numeric>Total</TH>
                  </tr>
                </THead>
                <TBody>
                  {[...collections.groups, collections.total].map((g) => (
                    <TR key={g.group}>
                      <TD className={g.group === "total" ? "font-semibold text-ink" : "text-ink"}>
                        {g.label}
                      </TD>
                      <TD numeric>{g.receipts}</TD>
                      {methods.map((m) => (
                        <TD key={m} numeric>
                          {amount(g.byMethod[m] ?? 0)}
                        </TD>
                      ))}
                      <TD numeric className={g.group === "total" ? "font-semibold" : undefined}>
                        {showMoney(g.totalPesewas)}
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}

      {view === "billed" && (
        <Section
          title="Billed by category"
          description="Without reversed charges. Set categories under Fee items."
        >
          {categories.length === 0 ? (
            <p className="text-base text-ink-2">Nothing billed yet.</p>
          ) : (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Category</TH>
                    <TH numeric>Charged</TH>
                    <TH numeric>Discounts</TH>
                    <TH numeric>Net</TH>
                  </tr>
                </THead>
                <TBody>
                  {categories.map((c) => (
                    <TR key={c.category}>
                      <TD className="text-ink">
                        {FEE_CATEGORY_LABELS[c.category as FeeCategory] ?? c.category}
                      </TD>
                      <TD numeric>{showMoney(c.chargedPesewas)}</TD>
                      <TD numeric>{showMoney(c.discountedPesewas)}</TD>
                      <TD numeric>{showMoney(c.netPesewas)}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableFrame>
          )}
        </Section>
      )}
    </div>
  );
}

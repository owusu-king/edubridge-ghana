import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { FilterDate, FilterForm, FilterSelect } from "@/components/ui/filters";
import { PageBar, Section } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { ActionButton, ImportStatementDialog, OpenLineActions } from "@/components/finance/finance-forms";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { getReconciliation } from "@/server/finance/bank";
import { listFinanceAccounts } from "@/server/finance/service";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  explainLineAction,
  importStatementAction,
  matchLineAction,
  rematchAction,
  unmatchLineAction,
} from "../actions";

export const metadata: Metadata = { title: "Finances · Bank statements" };

const monthName = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

type Line = Awaited<ReturnType<typeof getReconciliation>>["lines"][number];

/** What a line is matched to, what it could be, or that nothing matches. */
function MatchedTo({ line: l }: { line: Line }) {
  return l.match ? (
    <StatusText tone="positive">
      {l.match.kind === "other" ? `Explained: ${l.match.label}` : l.match.label}
      {l.match.automatic ? " (automatic)" : ""}
    </StatusText>
  ) : l.candidates.length > 0 ? (
    <span className="text-sm text-ink-2">Could be: {l.candidates.map((c) => c.label).join("; ")}</span>
  ) : (
    <StatusText tone="caution">Nothing in EduBridge matches</StatusText>
  );
}

/**
 * One bank account's statement for a month, line by line against what EduBridge recorded: deposits of cash and
 * cheques, families' bank payments and expenses. Open items on both sides are what someone must look into.
 */
export default async function BankStatementsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ account?: string; month?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "finance.view")) notFound();
  const slug = ctx.tenant.slug;
  const show = moneyFormatter(ctx.tenant.currencyCode);
  const banks = (await listFinanceAccounts(db(), ctx)).filter((a) => a.kind === "bank");
  if (banks.length === 0)
    return (
      <p className="text-base text-ink-2">
        Add a bank account under{" "}
        <Link href={schoolPath(slug, "finance/accounts") as Route} className="text-accent hover:underline">
          Accounts
        </Link>{" "}
        first.
      </p>
    );
  const account = banks.find((b) => b.id === search.account) ?? banks[0]!;
  const month =
    search.month && /^\d{4}-\d{2}$/.test(search.month)
      ? search.month
      : todayIn(ctx.tenant.timezone).slice(0, 7);
  const rec = await getReconciliation(db(), ctx, account.id, month);
  const canManage = allowed(ctx, "finance.manage");
  const amountCell = (minor: number) => (
    <span className={minor < 0 ? "text-ink" : "text-positive"}>
      {minor < 0 ? `−${show(-minor)}` : `+${show(minor)}`}
    </span>
  );

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          canManage && (
            <ImportStatementDialog
              // A new account starts a new dialog, never the last account's result.
              key={account.id}
              account={account.name}
              action={importStatementAction.bind(null, slug, account.id)}
            />
          )
        }
      >
        <FilterForm action={schoolPath(slug, "finance/bank")} label="Choose account and month">
          <FilterSelect
            name="account"
            label="Account"
            value={account.id}
            className="max-sm:basis-full sm:min-w-52"
          >
            {banks.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
                {b.status === "closed" ? " (closed)" : ""}
              </option>
            ))}
          </FilterSelect>
          <FilterDate name="month" label="Month" month value={month} />
        </FilterForm>
      </PageBar>

      <Section
        title={`${monthName(month)}: ${account.name}`}
        description={
          rec.lines.length === 0
            ? "No lines this month."
            : `${show(rec.summary.inPesewas)} in, ${show(rec.summary.outPesewas)} out. ${
                rec.summary.unmatchedLines === 0
                  ? "Every line is matched."
                  : `${rec.summary.unmatchedLines} line${rec.summary.unmatchedLines === 1 ? "" : "s"} for ${show(rec.summary.unmatchedPesewas)} still to match.`
              }`
        }
        aside={
          canManage && rec.summary.unmatchedLines > 0 ? (
            <ActionButton action={rematchAction.bind(null, slug, account.id)} label="Match again" />
          ) : null
        }
      >
        {rec.lines.length > 0 && (
          <TableFrame>
            <Table>
              <THead>
                <tr>
                  <TH className="hidden sm:table-cell">Date</TH>
                  <TH>Line</TH>
                  <TH numeric className="hidden sm:table-cell">
                    Amount
                  </TH>
                  <TH className="hidden sm:table-cell">Matched to</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {rec.lines.map((l) => (
                  <TR key={l.id}>
                    <TD className="hidden whitespace-nowrap sm:table-cell">{formatCalendarDate(l.lineOn)}</TD>
                    <TD>
                      {l.description}
                      {l.reference && <span className="block text-sm text-ink-3">{l.reference}</span>}
                      <span className="block text-sm text-ink-3 sm:hidden">
                        {formatCalendarDate(l.lineOn)}
                      </span>
                      <div className="font-medium tabular-nums sm:hidden">{amountCell(l.amountPesewas)}</div>
                      <div className="mt-1 sm:hidden">
                        <MatchedTo line={l} />
                      </div>
                    </TD>
                    <TD numeric className="hidden sm:table-cell">
                      {amountCell(l.amountPesewas)}
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <MatchedTo line={l} />
                    </TD>
                    <TD className="text-right">
                      {canManage &&
                        (l.match ? (
                          <RowActionMenu
                            label={`More actions for the line of ${formatCalendarDate(l.lineOn)}`}
                            items={[
                              {
                                label: "Unmatch",
                                danger: true,
                                action: unmatchLineAction.bind(null, slug, l.id),
                              },
                            ]}
                          />
                        ) : (
                          <OpenLineActions
                            line={`the line of ${formatCalendarDate(l.lineOn)}`}
                            candidates={l.candidates.map((c) => ({
                              label: c.label.split(" (")[0]!,
                              match: matchLineAction.bind(null, slug, l.id, c.kind, c.id),
                            }))}
                            explain={explainLineAction.bind(null, slug, l.id)}
                          />
                        ))}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <Section
          title="Deposits missing from statements"
          description="Recorded up to this month, on no imported statement."
        >
          {rec.depositsNotOnStatement.length === 0 ? (
            <p className="text-base text-ink-2">None.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
              {rec.depositsNotOnStatement.map((d) => (
                <li key={d.id} className="flex justify-between gap-3 px-4 py-2.5 text-base">
                  <span>
                    {d.label} <span className="text-sm text-ink-3">{formatCalendarDate(d.on)}</span>
                  </span>
                  <span className="tabular-nums">{show(d.amountPesewas)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
        <Section
          title="Expenses missing from statements"
          description="Paid from this account up to this month, on no imported statement."
        >
          {rec.expensesNotOnStatement.length === 0 ? (
            <p className="text-base text-ink-2">None.</p>
          ) : (
            <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
              {rec.expensesNotOnStatement.map((e) => (
                <li key={e.id} className="flex justify-between gap-3 px-4 py-2.5 text-base">
                  <span>
                    {e.label} <span className="text-sm text-ink-3">{formatCalendarDate(e.on)}</span>
                  </span>
                  <span className="tabular-nums">{show(e.amountPesewas)}</span>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>
    </div>
  );
}

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StatusText } from "@/components/ui/badge";
import { PageBar, Section } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { DepositForm, ReasonMenu } from "@/components/finance/finance-forms";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listDeposits, listFinanceAccounts, listUndepositedReceipts } from "@/server/finance/service";
import { formatCalendarDate, todayIn } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { cancelDepositAction, createDepositAction } from "../actions";

export const metadata: Metadata = { title: "Finances · Cash to bank" };

/** Cash and cheques received but not yet banked, and the deposits that took them to the bank. */
export default async function DepositsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const view = search.view === "deposits" ? "deposits" : "receipts";
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "finance.view")) notFound();
  const slug = ctx.tenant.slug;
  const show = moneyFormatter(ctx.tenant.currencyCode);
  const [receipts, deposits, accounts] = await Promise.all([
    listUndepositedReceipts(db(), ctx),
    view === "deposits" ? listDeposits(db(), ctx) : [],
    view === "receipts" ? listFinanceAccounts(db(), ctx) : [],
  ]);
  const banks = accounts.filter((a) => a.kind === "bank" && a.status === "active");
  const held = receipts.reduce((s, r) => s + r.amountPesewas, 0);
  const canManage = allowed(ctx, "finance.manage");
  const path = schoolPath(slug, "finance/deposits");
  const canCancel = allowed(ctx, "expenses.approve");

  return (
    <div className="space-y-6">
      <PageBar>
        <Views
          label="Cash to bank"
          current={view}
          views={[
            { id: "receipts", label: "Not yet banked", href: path, count: receipts.length || undefined },
            { id: "deposits", label: "Deposits", href: `${path}?view=deposits` },
          ]}
        />
      </PageBar>
      {view === "receipts" && (
        <Section
          title="Not yet banked"
          description={
            receipts.length === 0
              ? undefined
              : `${receipts.length} cash and cheque receipt${receipts.length === 1 ? "" : "s"} for ${show(held)} not in a deposit yet.`
          }
        >
          {receipts.length === 0 ? (
            <p className="text-base text-ink-2">All cash and cheques are banked.</p>
          ) : banks.length === 0 ? (
            <p className="text-base text-ink-2">
              Add a bank account under{" "}
              <Link
                href={schoolPath(slug, "finance/accounts") as Route}
                className="text-accent hover:underline"
              >
                Accounts
              </Link>{" "}
              first.
            </p>
          ) : canManage ? (
            <DepositForm
              action={createDepositAction.bind(null, slug)}
              currency={ctx.tenant.currencyCode}
              receipts={receipts}
              bankAccounts={banks.map((b) => ({ value: b.id, label: b.name }))}
              today={todayIn(ctx.tenant.timezone)}
            />
          ) : (
            <p className="text-base text-ink-2">The Proprietor or Accountant records deposits.</p>
          )}
        </Section>
      )}

      {view === "deposits" && (
        <Section title="Deposits">
          {deposits.length === 0 ? (
            <p className="text-base text-ink-2">No deposits recorded yet.</p>
          ) : (
            <TableFrame>
              <Table>
                <THead>
                  <tr>
                    <TH>Deposit</TH>
                    <TH className="hidden sm:table-cell">Account</TH>
                    <TH numeric className="hidden sm:table-cell">
                      Receipts
                    </TH>
                    <TH numeric>Amount</TH>
                    <TH>Status</TH>
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  </tr>
                </THead>
                <TBody>
                  {deposits.map((d) => (
                    <TR key={d.id}>
                      <TD>
                        {d.depositNumber}
                        <span className="block text-sm text-ink-3">
                          {formatCalendarDate(d.depositedOn)}
                          {d.slipReference ? ` · slip ${d.slipReference}` : ""}
                        </span>
                      </TD>
                      <TD className="hidden sm:table-cell">{d.accountName}</TD>
                      <TD numeric className="hidden sm:table-cell">
                        {d.receipts}
                      </TD>
                      <TD numeric>{show(d.amountPesewas)}</TD>
                      <TD>
                        {d.cancelled ? (
                          <StatusText tone="neutral">Cancelled: {d.cancelled.reason}</StatusText>
                        ) : d.onStatement ? (
                          <StatusText tone="positive">On the bank statement</StatusText>
                        ) : (
                          <StatusText tone="caution">Not yet on a statement</StatusText>
                        )}
                      </TD>
                      <TD className="text-right">
                        {canCancel && !d.cancelled && !d.onStatement && (
                          <ReasonMenu
                            action={cancelDepositAction.bind(null, slug, d.id)}
                            menuLabel={`More actions for deposit ${d.depositNumber}`}
                            item="Cancel deposit"
                            title={`Cancel deposit ${d.depositNumber}?`}
                            description="Its receipts become Not yet banked. The record and your reason are kept."
                            submitLabel="Cancel deposit"
                          />
                        )}
                      </TD>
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

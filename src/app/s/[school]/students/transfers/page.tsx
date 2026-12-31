import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRightLeft } from "lucide-react";
import { StatusText } from "@/components/ui/badge";
import { EmptyState, PageHeader, Section } from "@/components/ui/layout";
import { RowButtons } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listTransferSchools, listTransfers, type TransferRow } from "@/server/passport/transfers";
import { listClassOptions } from "@/server/students/service";
import { formatDate } from "@/lib/format";
import { moneyFormatter } from "@/lib/money";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  acceptTransferAction,
  approveTransferAction,
  cancelTransferAction,
  declineTransferAction,
  importRecordAction,
  requestTransferAction,
} from "./actions";
import {
  AcceptTransferDialog,
  ApproveTransferDialog,
  EndTransferMenu,
  ImportRecordDialog,
  RequestTransferDialog,
} from "./transfer-forms";

export const metadata: Metadata = { title: "Transfers" };

const STATUS: Record<
  TransferRow["status"],
  { label: string; tone: "positive" | "caution" | "critical" | "neutral" }
> = {
  awaiting_consent: { label: "Waiting for the family", tone: "caution" },
  awaiting_origin: { label: "Waiting for the school", tone: "caution" },
  approved: { label: "Approved: ready to enrol", tone: "positive" },
  completed: { label: "Completed", tone: "positive" },
  declined: { label: "Declined", tone: "critical" },
  cancelled: { label: "Withdrawn", tone: "neutral" },
  expired: { label: "Expired", tone: "neutral" },
};

/** Transfer Passport: children moving in from and out to other schools, with their records. */
export default async function TransfersPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const showMoney = moneyFormatter(ctx.tenant.currencyCode);
  if (!allowed(ctx, "transfers.manage")) notFound();
  const slug = ctx.tenant.slug;
  const [rows, schools, classes] = await Promise.all([
    listTransfers(db(), ctx),
    listTransferSchools(db(), ctx.tenant.id),
    listClassOptions(db(), ctx),
  ]);
  const classOptions = classes.map((c) => ({ id: c.id, name: c.name }));
  const incoming = rows.filter((r) => r.direction === "incoming");
  const outgoing = rows.filter((r) => r.direction === "outgoing");
  const when = (d: Date) => formatDate(d, ctx.tenant.timezone);

  const status = (r: TransferRow) => (
    <>
      <StatusText tone={STATUS[r.status].tone}>{STATUS[r.status].label}</StatusText>
      {r.declineReason && <span className="block text-sm text-ink-3">{r.declineReason}</span>}
    </>
  );
  const table = (list: TransferRow[], label: string) => (
    <TableFrame>
      <Table>
        <THead>
          <tr>
            <TH>Child</TH>
            <TH className="hidden sm:table-cell">{label}</TH>
            <TH className="hidden md:table-cell">Started</TH>
            <TH className="hidden sm:table-cell">Status</TH>
            <TH>
              <span className="sr-only">Actions</span>
            </TH>
          </tr>
        </THead>
        <TBody>
          {list.map((r) => (
            <TR key={r.id}>
              <TD className="text-ink">
                {r.toStudentId ? (
                  <Link
                    href={schoolPath(slug, `students/${r.toStudentId}`) as Route}
                    className="text-accent hover:underline"
                  >
                    {r.childName}
                  </Link>
                ) : r.fromStudentId ? (
                  <Link
                    href={schoolPath(slug, `students/${r.fromStudentId}`) as Route}
                    className="text-accent hover:underline"
                  >
                    {r.childName}
                  </Link>
                ) : (
                  r.childName
                )}
                <span className="block text-sm text-ink-3">
                  {r.requestedBy === "guardian" ? "Started by the family" : "Requested by the new school"}
                </span>
                {/* On a phone the school and the status sit under the name, clear of the row's buttons. */}
                <span className="block space-y-0.5 text-sm text-ink-3 sm:hidden">
                  <span className="block">{r.otherSchool}</span>
                  {status(r)}
                </span>
              </TD>
              <TD className="hidden sm:table-cell">{r.otherSchool}</TD>
              <TD className="hidden whitespace-nowrap md:table-cell">{when(r.createdAt)}</TD>
              <TD className="hidden sm:table-cell">{status(r)}</TD>
              <TD className="w-px text-right">
                {r.direction === "outgoing" && r.status === "awaiting_origin" && (
                  <RowButtons>
                    <ApproveTransferDialog
                      action={approveTransferAction.bind(null, slug, r.id)}
                      child={r.childName}
                      balance={r.balancePesewas && r.balancePesewas > 0 ? showMoney(r.balancePesewas) : null}
                    />
                    <EndTransferMenu
                      kind="decline"
                      action={declineTransferAction.bind(null, slug, r.id)}
                      child={r.childName}
                    />
                  </RowButtons>
                )}
                {r.direction === "incoming" &&
                  ["awaiting_consent", "awaiting_origin", "approved"].includes(r.status) && (
                    <RowButtons>
                      {r.status === "approved" && (
                        <AcceptTransferDialog
                          action={acceptTransferAction.bind(null, slug, r.id)}
                          child={r.childName}
                          classes={classOptions}
                        />
                      )}
                      <EndTransferMenu
                        kind="withdraw"
                        action={cancelTransferAction.bind(null, slug, r.id)}
                        child={r.childName}
                      />
                    </RowButtons>
                  )}
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableFrame>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Transfers"
        back={{ href: schoolPath(slug, "students"), label: "Students" }}
        description="Nothing moves without the family's consent."
        actions={
          <>
            <ImportRecordDialog action={importRecordAction.bind(null, slug)} classes={classOptions} />
            <RequestTransferDialog action={requestTransferAction.bind(null, slug)} schools={schools} />
          </>
        }
      />
      <Section title="Joining this school">
        {incoming.length === 0 ? (
          <EmptyState
            icon={<ArrowRightLeft />}
            title="No children joining"
            description="Transfer requests appear here."
          />
        ) : (
          table(incoming, "From")
        )}
      </Section>
      <Section title="Leaving this school" description="Shown after the family consents.">
        {outgoing.length === 0 ? (
          <EmptyState
            icon={<ArrowRightLeft />}
            title="No children leaving"
            description="Requests from other schools appear here."
          />
        ) : (
          table(outgoing, "To")
        )}
      </Section>
    </div>
  );
}

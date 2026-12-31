import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ScrollText } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listAuditEvents } from "@/server/members/service";
import { auditLabel, auditSummary } from "@/lib/audit-labels";
import { formatDateTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

export const metadata: Metadata = { title: "Audit log" };

export default async function AuditPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ before?: string }>;
}) {
  const [{ school }, { before }] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "audit.view")) notFound();
  const { entries, nextCursor } = await listAuditEvents(db(), ctx, before);
  const base = schoolPath(ctx.tenant.slug, "audit");

  return (
    <div>
      {entries.length === 0 ? (
        <EmptyState icon={<ScrollText />} title="No entries" description="Sensitive changes appear here." />
      ) : (
        <div className="space-y-4">
          <TableFrame>
            <Table>
              <THead>
                <tr>
                  <TH className="hidden sm:table-cell">When</TH>
                  <TH className="hidden sm:table-cell">Who</TH>
                  <TH>What</TH>
                  <TH className="hidden md:table-cell">Details</TH>
                </tr>
              </THead>
              <TBody>
                {entries.map((entry) => (
                  <TR key={entry.id}>
                    <TD className="hidden whitespace-nowrap sm:table-cell">
                      {formatDateTime(entry.occurredAt, ctx.tenant.timezone)}
                    </TD>
                    <TD className="hidden text-ink sm:table-cell">
                      {entry.actorName ?? <span className="text-ink-3">System</span>}
                      {entry.bySupport && <span className="block text-sm text-ink-3">EduBridge support</span>}
                    </TD>
                    <TD className="font-medium text-ink">
                      {auditLabel(entry.action)}
                      <span className="block text-sm font-normal text-ink-3 sm:hidden">
                        {entry.actorName ?? "System"}
                        {entry.bySupport && " (EduBridge support)"} ·{" "}
                        {formatDateTime(entry.occurredAt, ctx.tenant.timezone)}
                      </span>
                    </TD>
                    <TD
                      className="hidden max-w-md truncate md:table-cell"
                      title={auditSummary(entry.metadata, ctx.tenant.currencyCode)}
                    >
                      {auditSummary(entry.metadata, ctx.tenant.currencyCode) || (
                        <span className="text-ink-3">—</span>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
          <nav aria-label="Audit log pages" className="flex justify-end gap-2">
            {before && (
              <Link href={base} className={buttonStyles("secondary", "sm")}>
                Newest
              </Link>
            )}
            {nextCursor && (
              <Link
                href={`${base}?before=${encodeURIComponent(nextCursor)}` as Route}
                className={buttonStyles("secondary", "sm")}
              >
                Older entries
              </Link>
            )}
          </nav>
        </div>
      )}
    </div>
  );
}

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { FilterForm, FilterSearch } from "@/components/ui/filters";
import { EmptyState, PageBar, Section } from "@/components/ui/layout";
import { PageNav } from "@/components/ui/page-nav";
import { Views } from "@/components/ui/tabs";
import { ListCard, Table, TableFrame, TBody, TD, TGroupRow, TH, THead, TR } from "@/components/ui/table";
import { db } from "@/server/db/client";
import { allowed } from "@/server/authz/permissions";
import { FAMILIES_PAGE_SIZE, formatPercent, listFamilies } from "@/server/fees/concessions";
import { getSiblingRule, previewSiblingDiscounts } from "@/server/fees/siblings";
import { listFeeItems } from "@/server/fees/structure";
import { FIRST_CHILD_LABELS, ordinalPlace } from "@/lib/siblings";
import { formatPhone } from "@/lib/phone";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { applySiblingDiscountsAction, saveSiblingRuleAction } from "./actions";
import { ApplySiblingDiscounts, SiblingRuleForm } from "./sibling-controls";

export const metadata: Metadata = { title: "Fees · Families" };

/** Waiting changes shown before applying; the rest are counted (a new rule can change hundreds at once). */
const PENDING_SHOWN = 50;

type Search = { q?: string; page?: string; view?: string };

export default async function FamiliesPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<Search>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "fees.view")) notFound();
  const slug = ctx.tenant.slug;
  const canManage = allowed(ctx, "fees.manage") && ctx.campusIds === null;
  const q = search.q?.trim().slice(0, 60) || undefined;
  const view = search.view === "discount" ? "discount" : "families";
  const requestedPage = Math.max(1, Math.min(10_000, Number.parseInt(search.page ?? "1", 10) || 1));
  const [result, rule, changes, items] = await Promise.all([
    view === "families" ? listFamilies(db(), ctx, { q, page: requestedPage }) : null,
    view === "discount" ? getSiblingRule(db(), ctx) : null,
    // Counted on both views, so changes waiting to be applied are never out of sight.
    previewSiblingDiscounts(db(), ctx),
    view === "discount" && canManage ? listFeeItems(db(), ctx) : [],
  ]);
  const path = schoolPath(slug, "fees/families");
  const pageHref = (page: number) => {
    const qs = new URLSearchParams({ ...(q ? { q } : {}), page: String(page) });
    return `${path}?${qs.toString()}` as Route;
  };
  const pending = changes.filter((c) => c.change !== "keep");
  const count = (kind: string) => changes.filter((c) => c.change === kind).length;
  const describe = (c: (typeof changes)[number]) =>
    c.change === "end"
      ? `Ends: ${c.current!.label}`
      : `${formatPercent(c.proposed!.percentBasisPoints)} as the ${ordinalPlace(c.proposed!.place)} child${c.change === "replace" ? " (changed)" : ""}`;

  const bar = (
    <PageBar>
      <Views
        label="Families shown"
        current={view}
        views={[
          { id: "families", label: "Siblings", href: path },
          {
            id: "discount",
            label: "Sibling discount",
            href: `${path}?view=discount`,
            count: pending.length || undefined,
          },
        ]}
      />
    </PageBar>
  );

  if (rule)
    return (
      <div className="space-y-6">
        {bar}
        <Section
          title="Sibling discount"
          description={
            rule.configured
              ? `${FIRST_CHILD_LABELS[rule.firstChild]} pays in full; second child ${rule.secondPercentBasisPoints ? formatPercent(rule.secondPercentBasisPoints) : "no discount"}${rule.laterPercentBasisPoints ? `, later ${formatPercent(rule.laterPercentBasisPoints)}` : ""}.`
              : "Set who pays in full and the discount for other children."
          }
          aside={
            canManage &&
            pending.length > 0 && (
              <ApplySiblingDiscounts
                action={applySiblingDiscountsAction.bind(null, slug)}
                added={count("add")}
                replaced={count("replace")}
                ended={count("end")}
              />
            )
          }
        >
          {canManage && (
            <SiblingRuleForm
              action={saveSiblingRuleAction.bind(null, slug)}
              feeItems={items.filter((i) => i.status === "active").map((i) => ({ id: i.id, name: i.name }))}
              defaults={{
                firstChild: rule.firstChild,
                secondPercent: rule.secondPercentBasisPoints
                  ? formatPercent(rule.secondPercentBasisPoints).replace("%", "")
                  : "",
                laterPercent: rule.laterPercentBasisPoints
                  ? formatPercent(rule.laterPercentBasisPoints).replace("%", "")
                  : "",
                feeItemId: rule.feeItemId ?? "",
              }}
            />
          )}
          {pending.length > 0 && (
            <div className="space-y-2">
              <h3 className="text-base font-semibold text-ink">Waiting to be applied</h3>
              <TableFrame>
                <Table>
                  <caption className="sr-only">Sibling discount changes waiting to be applied</caption>
                  <THead>
                    <tr>
                      <TH>Child</TH>
                      <TH className="hidden sm:table-cell">Class</TH>
                      <TH>Change</TH>
                    </tr>
                  </THead>
                  <TBody>
                    {pending.slice(0, PENDING_SHOWN).map((c) => (
                      <TR key={c.studentId}>
                        <TD className="text-ink">{c.name || c.admissionNumber || "A former student"}</TD>
                        <TD className="hidden sm:table-cell">
                          {c.className ?? <span className="text-ink-3">—</span>}
                        </TD>
                        <TD>{describe(c)}</TD>
                      </TR>
                    ))}
                  </TBody>
                </Table>
              </TableFrame>
              {pending.length > PENDING_SHOWN && (
                <p className="text-sm text-ink-3">
                  First {PENDING_SHOWN} of {pending.length}. All {pending.length} are applied together.
                </p>
              )}
            </div>
          )}
        </Section>
      </div>
    );

  const { families, total, page } = result!;
  const pages = Math.max(1, Math.ceil(total / FAMILIES_PAGE_SIZE));
  return (
    <div className="space-y-6">
      {bar}
      <ListCard
        toolbar={
          <FilterForm action={path} label="Find families">
            <FilterSearch
              label="Guardian, phone, child or admission number"
              placeholder="Guardian, phone or child"
              value={q}
            />
            {q && (
              <Link href={path} className={buttonStyles("ghost")}>
                Clear
              </Link>
            )}
            {total > 0 && (
              <p className="px-1 text-sm text-ink-3">
                {total}{" "}
                {q
                  ? total === 1
                    ? "family matches"
                    : "families match"
                  : `${total === 1 ? "family" : "families"} sharing a guardian`}
              </p>
            )}
          </FilterForm>
        }
      >
        {families.length === 0 ? (
          <EmptyState
            plain
            icon={<Users />}
            title={q ? "No families match" : "No siblings yet"}
            description={
              q
                ? "Try another name, phone or admission number."
                : "Families with two or more active students sharing a guardian appear here."
            }
          />
        ) : (
          <Table>
            <caption className="sr-only">Siblings, by family</caption>
            <THead>
              <tr>
                <TH>Child</TH>
                <TH className="hidden sm:table-cell">Class</TH>
                <TH>Scholarships and discounts</TH>
              </tr>
            </THead>
            {families.map((family) => (
              <TBody key={family.guardianId} className="border-t border-line first-of-type:border-t-0">
                <TGroupRow>
                  <th scope="rowgroup" colSpan={3} className="px-5 py-2.5 text-left font-medium text-ink">
                    {family.guardianName}
                    {family.phone && (
                      <span className="ml-2 text-sm font-normal whitespace-nowrap text-ink-3">
                        {formatPhone(family.phone)}
                      </span>
                    )}
                  </th>
                </TGroupRow>
                {family.children.map((child) => (
                  <TR key={child.id}>
                    <TD>
                      <Link
                        href={schoolPath(slug, `students/${child.id}?view=fees`)}
                        className="font-medium text-ink hover:underline"
                      >
                        {child.name}
                      </Link>
                      <span className="block font-mono text-xs text-ink-3">{child.admissionNumber}</span>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      {child.className ?? <span className="text-ink-3">Not in a class</span>}
                    </TD>
                    <TD>
                      {child.concessions.length ? (
                        child.concessions.join(", ")
                      ) : (
                        <span className="text-ink-3">None</span>
                      )}
                    </TD>
                  </TR>
                ))}
              </TBody>
            ))}
          </Table>
        )}
      </ListCard>
      <PageNav label="Family pages" page={page} pages={pages} href={pageHref} />
    </div>
  );
}

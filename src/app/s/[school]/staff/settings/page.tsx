import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/ui/action-forms";
import { Hint } from "@/components/ui/hint";
import { EmptyState, PageBar } from "@/components/ui/layout";
import { RowActionMenu } from "@/components/ui/row-menu";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Views } from "@/components/ui/tabs";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listLeaveTypes } from "@/server/staff/leave";
import { listStaffLists, type NamedItem, type StaffListKind } from "@/server/staff/records";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  addStaffListItemAction,
  addSuggestedLeaveTypesAction,
  saveLeaveTypeAction,
  setLeaveTypeArchivedAction,
  setStaffListItemArchivedAction,
} from "../actions";
import { AddNameDialog, LeaveTypeDialog } from "../staff-controls";

export const metadata: Metadata = { title: "Staff settings" };

const VIEWS = ["leave", "positions", "departments"] as const;
type View = (typeof VIEWS)[number];

const NAMES = {
  positions: {
    key: "positions",
    kind: "position",
    title: "Positions",
    example: "Such as Class teacher, Accountant or Driver.",
  },
  departments: {
    key: "departments",
    kind: "department",
    title: "Departments",
    example: "Such as Teaching, Kitchen or Transport.",
  },
} as const;

function Name({ name, archived }: { name: string; archived: boolean }) {
  return (
    <span className={archived ? "text-ink-3" : "text-ink"}>
      {name}
      {archived && <Badge className="ml-2">Archived</Badge>}
    </span>
  );
}

function NameList({
  slug,
  kind,
  title,
  items,
}: {
  slug: string;
  kind: StaffListKind;
  title: string;
  items: NamedItem[];
}) {
  return (
    <TableFrame>
      <Table>
        <caption className="sr-only">{title}</caption>
        <TBody>
          {items.map((item) => (
            <TR key={item.id}>
              <TD>
                <Name name={item.name} archived={item.archived} />
              </TD>
              <TD className="w-px py-1.5 text-right">
                <RowActionMenu
                  label={`More actions for ${item.name}`}
                  items={[
                    {
                      label: item.archived ? "Restore" : "Archive",
                      danger: !item.archived,
                      action: setStaffListItemArchivedAction.bind(null, slug, kind, item.id, !item.archived),
                    },
                  ]}
                />
              </TD>
            </TR>
          ))}
        </TBody>
      </Table>
    </TableFrame>
  );
}

/** Departments, positions and leave types: the school's own lists (HR-02, HR-03a). */
export default async function StaffSettingsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "staff.manage")) notFound();
  const slug = ctx.tenant.slug;
  const view: View = VIEWS.find((v) => v === search.view) ?? "leave";
  const base = schoolPath(slug, "staff/settings");
  const [lists, types] = await Promise.all([
    view === "leave" ? null : listStaffLists(db(), ctx),
    view === "leave" ? listLeaveTypes(db(), ctx) : [],
  ]);
  const suggest = addSuggestedLeaveTypesAction.bind(null, slug);
  const names = view === "leave" ? null : NAMES[view];

  return (
    <div className="space-y-6">
      <PageBar
        actions={
          names ? (
            <AddNameDialog
              key={names.kind}
              action={addStaffListItemAction.bind(null, slug, names.kind)}
              what={names.kind}
              example={names.example}
            />
          ) : (
            <>
              {types.length > 0 && (
                <RowActionMenu
                  label="More actions for leave types"
                  size="md"
                  items={[{ label: "Add suggested types", action: suggest }]}
                />
              )}
              <LeaveTypeDialog action={saveLeaveTypeAction.bind(null, slug, null)} />
            </>
          )
        }
      >
        <div className="relative flex min-w-0 items-center gap-2">
          <Views
            label="Staff lists"
            current={view}
            views={[
              { id: "leave", label: "Leave types", href: base },
              { id: "positions", label: "Positions", href: `${base}?view=positions` },
              { id: "departments", label: "Departments", href: `${base}?view=departments` },
            ]}
          />
          {view === "leave" && (
            <Hint about="leave types">
              Working days a year. The suggested types follow the Labour Act 2003 minimums; check your own
              policy.
            </Hint>
          )}
        </div>
      </PageBar>

      {names &&
        lists &&
        (lists[names.key].length === 0 ? (
          <EmptyState title={`No ${names.title.toLowerCase()} yet`} description={names.example} />
        ) : (
          <NameList slug={slug} kind={names.kind} title={names.title} items={lists[names.key]} />
        ))}

      {view === "leave" &&
        (types.length === 0 ? (
          <EmptyState
            title="No leave types yet"
            description="The suggested types follow the Labour Act 2003 minimums; check your own policy."
            action={<ActionButton action={suggest} label="Add suggested types" size="md" />}
          />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Leave types</caption>
              <THead>
                <tr>
                  <TH>Leave</TH>
                  <TH numeric>Days a year</TH>
                  <TH className="hidden sm:table-cell">Paid</TH>
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                </tr>
              </THead>
              <TBody>
                {types.map((t) => (
                  <TR key={t.id}>
                    <TD>
                      <Name name={t.name} archived={t.archived} />
                      {!t.paid && <span className="block text-sm text-ink-3 sm:hidden">Unpaid</span>}
                    </TD>
                    <TD numeric>{t.daysPerYear ?? <span className="text-ink-3">No limit</span>}</TD>
                    <TD className="hidden sm:table-cell">{t.paid ? "Paid" : "Unpaid"}</TD>
                    <TD className="w-px py-1.5 text-right">
                      <RowActionMenu
                        label={`More actions for ${t.name}`}
                        items={[
                          {
                            label: "Edit",
                            dialog: (
                              <LeaveTypeDialog
                                action={saveLeaveTypeAction.bind(null, slug, t.id)}
                                values={t}
                              />
                            ),
                          },
                          {
                            label: t.archived ? "Restore" : "Archive",
                            danger: !t.archived,
                            action: setLeaveTypeArchivedAction.bind(null, slug, t.id, !t.archived),
                          },
                        ]}
                      />
                    </TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        ))}
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Users } from "lucide-react";
import { Badge, StatusText } from "@/components/ui/badge";
import { Avatar, EmptyState, PageHeader } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { Tabs } from "@/components/ui/tabs";
import { allowed, isRole, ROLE_LABELS } from "@/server/authz/permissions";
import { listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { ASSIGNABLE_ROLES, listPendingInvitations } from "@/server/members/service";
import { listMembers } from "@/server/tenancy/service";
import { formatDate, formatDateTime, initials } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import {
  inviteMemberAction,
  reissueInvitationAction,
  revokeInvitationAction,
  setMemberStatusAction,
  updateMemberAction,
} from "./actions";
import { InvitationActions, InviteMemberDialog, MemberActions } from "./member-controls";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "members.view")) notFound();
  const [members, invitations, campuses] = await Promise.all([
    listMembers(db(), ctx),
    listPendingInvitations(db(), ctx),
    listCampuses(db(), ctx),
  ]);
  const tz = ctx.tenant.timezone;
  const slug = ctx.tenant.slug;
  const base = schoolPath(slug, "members");
  const view = search.view === "invitations" ? "invitations" : "members";
  const active = members.filter((m) => m.status === "active").length;

  const isOwner = ctx.roles.includes("owner");
  const canManage = allowed(ctx, "members.manage") && ctx.campusIds === null;
  const roleOptions = ASSIGNABLE_ROLES.filter((r) => r !== "owner" || isOwner).map((r) => ({
    value: r,
    label: ROLE_LABELS[r],
  }));
  const activeCampuses = campuses.filter((c) => c.status === "active");
  const campusOptions = activeCampuses.map((c) => ({ value: c.id, label: c.name }));
  const campusName = new Map(campuses.map((c) => [c.id, c.name]));
  const scopeLabel = (ids: string[] | null) =>
    ids ? ids.map((id) => campusName.get(id) ?? "Unknown campus").join(", ") : "All campuses";
  const roleLabel = (r: string) => (isRole(r) ? ROLE_LABELS[r] : r);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Members"
        description={`${active} active of ${members.length}`}
        actions={
          canManage && (
            <InviteMemberDialog
              action={inviteMemberAction.bind(null, slug)}
              roleOptions={roleOptions}
              campusOptions={campusOptions}
            />
          )
        }
      />

      {/* The second tab stays while it is open, so revoking the last invitation does not empty the page. */}
      {(invitations.length > 0 || view === "invitations") && (
        <Tabs
          label="Members"
          current={view}
          tabs={[
            { id: "members", label: "Members", href: base },
            {
              id: "invitations",
              label: "Invitations",
              href: `${base}?view=invitations`,
              count: invitations.length || undefined,
            },
          ]}
        />
      )}

      {view === "invitations" ? null : members.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No members yet"
          description="People appear once they accept an invitation."
        />
      ) : (
        <TableFrame>
          <Table>
            <caption className="sr-only">Members of {ctx.tenant.name}</caption>
            <THead>
              <tr>
                <TH>Name</TH>
                <TH className="hidden sm:table-cell">Roles</TH>
                {campuses.length > 1 && <TH className="hidden md:table-cell">Campuses</TH>}
                <TH className="hidden md:table-cell">Status</TH>
                <TH className="hidden lg:table-cell">Last sign-in</TH>
                <TH className="hidden xl:table-cell" numeric>
                  Joined
                </TH>
                {canManage && (
                  <TH>
                    <span className="sr-only">Actions</span>
                  </TH>
                )}
              </tr>
            </THead>
            <TBody>
              {members.map((member) => {
                const memberIsOwner = member.roles.includes("owner");
                const editable = canManage && (!memberIsOwner || isOwner);
                // Parent/student-only access will move to guardian and student records; it is not edited here.
                const hasStaffRole = member.roles.some((r) =>
                  (ASSIGNABLE_ROLES as readonly string[]).includes(r),
                );
                return (
                  <TR key={member.membershipId}>
                    <TD>
                      <div className="flex items-center gap-3">
                        <Avatar label={member.name} initials={initials(member.name)} size="sm" />
                        <div className="min-w-0">
                          <p className="truncate font-medium text-ink">{member.name}</p>
                          {/* A long address breaks after its @, not anywhere. */}
                          <p className="text-sm break-words text-ink-3 sm:truncate">
                            {member.email.split("@")[0]}@<wbr />
                            {member.email.split("@")[1]}
                          </p>
                          <p className="text-sm text-ink-2 sm:hidden">
                            {member.roles.map((role) => ROLE_LABELS[role]).join(", ")}
                          </p>
                          {/* On a phone only what is unusual is said. */}
                          {member.status !== "active" && (
                            <span className="text-sm md:hidden">
                              <StatusText tone="neutral">Suspended</StatusText>
                            </span>
                          )}
                        </div>
                      </div>
                    </TD>
                    <TD className="hidden sm:table-cell">
                      <span className="flex flex-wrap gap-1">
                        {member.roles.map((role) => (
                          <Badge key={role}>{ROLE_LABELS[role]}</Badge>
                        ))}
                      </span>
                    </TD>
                    {campuses.length > 1 && (
                      <TD className="hidden md:table-cell">{scopeLabel(member.campusIds)}</TD>
                    )}
                    <TD className="hidden md:table-cell">
                      {member.status === "active" ? (
                        <StatusText tone="positive">Active</StatusText>
                      ) : (
                        <StatusText tone="neutral">Suspended</StatusText>
                      )}
                    </TD>
                    <TD className="hidden lg:table-cell">
                      {member.lastLoginAt ? (
                        formatDateTime(member.lastLoginAt, tz)
                      ) : (
                        <span className="text-ink-3">Never</span>
                      )}
                    </TD>
                    <TD className="hidden xl:table-cell" numeric>
                      {formatDate(member.joinedAt, tz)}
                    </TD>
                    {canManage && (
                      <TD className="w-px py-1.5 text-right">
                        <MemberActions
                          name={member.name}
                          status={member.status}
                          roles={member.roles.filter((r) =>
                            (ASSIGNABLE_ROLES as readonly string[]).includes(r),
                          )}
                          campusIds={member.campusIds}
                          canEdit={editable && hasStaffRole}
                          canChangeStatus={editable && member.userId !== ctx.userId}
                          roleOptions={roleOptions}
                          campusOptions={campusOptions}
                          update={updateMemberAction.bind(null, slug, member.membershipId)}
                          toggleStatus={setMemberStatusAction.bind(
                            null,
                            slug,
                            member.membershipId,
                            member.status === "active" ? "suspended" : "active",
                          )}
                        />
                      </TD>
                    )}
                  </TR>
                );
              })}
            </TBody>
          </Table>
        </TableFrame>
      )}

      {view === "invitations" &&
        (invitations.length === 0 ? (
          <EmptyState
            title="No invitations waiting"
            description="An invitation is listed until it is used."
          />
        ) : (
          <TableFrame>
            <Table>
              <caption className="sr-only">Pending invitations, single use, valid for 7 days</caption>
              <THead>
                <tr>
                  <TH>Email</TH>
                  <TH className="hidden sm:table-cell">Roles</TH>
                  {campuses.length > 1 && <TH className="hidden lg:table-cell">Campuses</TH>}
                  <TH className="hidden md:table-cell" numeric>
                    Expires
                  </TH>
                  {canManage && (
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  )}
                </tr>
              </THead>
              <TBody>
                {invitations.map((invite) => (
                  <TR key={invite.id}>
                    <TD className="text-ink">
                      {invite.email}
                      {invite.invitedBy && (
                        <p className="text-sm text-ink-3">Invited by {invite.invitedBy}</p>
                      )}
                    </TD>
                    <TD className="hidden sm:table-cell">{invite.roles.map(roleLabel).join(", ")}</TD>
                    {campuses.length > 1 && (
                      <TD className="hidden lg:table-cell">{scopeLabel(invite.campusIds)}</TD>
                    )}
                    <TD className="hidden md:table-cell" numeric>
                      {formatDate(invite.expiresAt, tz)}
                    </TD>
                    {canManage && (
                      <TD className="w-px py-1.5 text-right">
                        {(!invite.roles.includes("owner") || isOwner) && (
                          <InvitationActions
                            email={invite.email}
                            reissue={reissueInvitationAction.bind(null, slug, invite.id)}
                            revoke={revokeInvitationAction.bind(null, slug, invite.id)}
                          />
                        )}
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        ))}
    </div>
  );
}

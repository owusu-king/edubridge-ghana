import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Section } from "@/components/ui/layout";
import { GUARDIAN_FLAG_LABELS } from "@/lib/guardians";
import { formatPhone } from "@/lib/phone";
import { schoolPath } from "@/lib/routes";
import type { TenantContext } from "@/server/tenancy/service";
import { allowed } from "@/server/authz/permissions";
import { RELATIONSHIP_LABELS, type GuardianLink } from "@/server/students/guardians";
import {
  addGuardianAction,
  inviteGuardianAction,
  makePrimaryAction,
  setParentAccessAction,
  unlinkGuardianAction,
  updateGuardianAction,
} from "./guardian-actions";
import { AddGuardianDialog, GuardianActions } from "./guardian-controls";
import { saveGuardianFlagsAction } from "./profile-actions";

/** The student's guardians: who they are, how to reach them and what they do for the child. */
export function GuardianList({
  ctx,
  studentId,
  guardians,
}: {
  ctx: TenantContext;
  studentId: string;
  guardians: GuardianLink[];
}) {
  const slug = ctx.tenant.slug;
  const canManage = allowed(ctx, "students.manage");
  const canManageParentAccess = allowed(ctx, "parents.access.manage");
  return (
    <Section
      title="Guardians"
      aside={
        canManage &&
        guardians.length < 4 && <AddGuardianDialog action={addGuardianAction.bind(null, slug, studentId)} />
      }
    >
      {guardians.length === 0 ? (
        <p className="text-base text-ink-3">No guardian yet. Add one to reach the family.</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface shadow-card">
          {guardians.map((g) => (
            <li key={g.guardianId} className="flex items-start justify-between gap-4 px-4 py-3.5">
              <div className="min-w-0 space-y-1">
                <p className="flex flex-wrap items-center gap-2 text-base font-medium text-ink">
                  {g.fullName}
                  {g.isPrimary && <Badge tone="accent">Primary contact</Badge>}
                  {g.portalBlockedAt && <Badge tone="critical">Blocked from parent view</Badge>}
                </p>
                <p className="text-sm text-ink-3">
                  {[
                    RELATIONSHIP_LABELS[g.relationship],
                    ...GUARDIAN_FLAG_LABELS.filter(([k]) => k !== "receivesMessages" && g[k]).map(
                      ([, l]) => l,
                    ),
                    ...(g.receivesMessages ? [] : ["No announcements by SMS"]),
                  ].join(" · ")}
                </p>
                {g.phone && (
                  <a href={`tel:${g.phone}`} className="block text-sm text-accent hover:underline">
                    {formatPhone(g.phone)}
                  </a>
                )}
                {g.email && <p className="text-sm break-all text-ink-2">{g.email}</p>}
                {g.otherStudents.length > 0 && (
                  <p className="text-sm text-ink-2">
                    Also guardian of{" "}
                    {g.otherStudents.map((o, i) => (
                      <span key={o.id}>
                        {i > 0 && ", "}
                        <Link
                          href={schoolPath(slug, `students/${o.id}`)}
                          className="text-accent hover:underline"
                        >
                          {o.name}
                        </Link>
                        {o.className && ` (${o.className})`}
                      </span>
                    ))}
                  </p>
                )}
              </div>
              {(canManage || (canManageParentAccess && g.phone)) && (
                <div className="shrink-0">
                  <GuardianActions
                    name={g.fullName}
                    edit={
                      canManage
                        ? { action: updateGuardianAction.bind(null, slug, g.guardianId), guardian: g }
                        : undefined
                    }
                    makePrimary={
                      canManage && !g.isPrimary
                        ? makePrimaryAction.bind(null, slug, studentId, g.guardianId)
                        : undefined
                    }
                    roles={
                      canManage
                        ? {
                            action: saveGuardianFlagsAction.bind(null, slug, studentId, g.guardianId),
                            flags: g,
                          }
                        : undefined
                    }
                    remove={
                      canManage ? unlinkGuardianAction.bind(null, slug, studentId, g.guardianId) : undefined
                    }
                    invite={
                      canManageParentAccess && g.phone && !g.portalBlockedAt
                        ? {
                            action: inviteGuardianAction.bind(null, slug, studentId, g.guardianId),
                            label: g.portalInvitedAt
                              ? "Invite to parent view again"
                              : "Invite to parent view",
                          }
                        : undefined
                    }
                    parentAccess={
                      canManageParentAccess && g.phone
                        ? {
                            action: setParentAccessAction.bind(null, slug, g.guardianId, !g.portalBlockedAt),
                            blocked: g.portalBlockedAt !== null,
                          }
                        : undefined
                    }
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

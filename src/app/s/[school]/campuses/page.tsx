import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { getPlanUsage, listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { formatDate } from "@/lib/format";
import { requireTenant } from "@/web/auth";
import { addCampusAction, renameCampusAction, setCampusStatusAction } from "./actions";
import { AddCampusDialog, CampusTable } from "./campus-manager";

export const metadata: Metadata = { title: "Campuses" };

export default async function CampusesPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "campuses.manage")) notFound();
  const [campuses, usage] = await Promise.all([listCampuses(db(), ctx), getPlanUsage(db(), ctx)]);
  const slug = ctx.tenant.slug;
  const canManage = ctx.campusIds === null;
  const atLimit = usage.activeCampuses >= usage.maxCampuses;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campuses"
        description={
          <>
            {usage.activeCampuses} of {usage.maxCampuses} {usage.maxCampuses === 1 ? "campus" : "campuses"} on
            the {usage.planName} plan
            {canManage && atLimit && ". Archive one to add another, or contact EduBridge."}
          </>
        }
        actions={canManage && !atLimit && <AddCampusDialog action={addCampusAction.bind(null, slug)} />}
      />
      <CampusTable
        campuses={campuses.map((c) => ({
          id: c.id,
          name: c.name,
          status: c.status,
          createdLabel: formatDate(c.createdAt, ctx.tenant.timezone),
          rename: renameCampusAction.bind(null, slug, c.id),
          toggle: setCampusStatusAction.bind(null, slug, c.id, c.status === "active" ? "archived" : "active"),
        }))}
      />
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allowed } from "@/server/authz/permissions";
import { getPlanUsage, listCampuses } from "@/server/campuses/service";
import { db } from "@/server/db/client";
import { formatDate } from "@/lib/format";
import { requireTenant } from "@/web/auth";
import { addCampusAction, renameCampusAction, setCampusStatusAction } from "./actions";
import { AddCampusForm, CampusTable } from "./campus-manager";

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
    <div className="space-y-8">
      {/* The page header names the page; this says how many the plan allows. */}
      <div className="space-y-3">
        <p className="text-sm text-ink-3">
          {usage.activeCampuses} of {usage.maxCampuses} active{" "}
          {usage.maxCampuses === 1 ? "campus" : "campuses"} on your {usage.planName} plan.
        </p>
        <CampusTable
          campuses={campuses.map((c) => ({
            id: c.id,
            name: c.name,
            status: c.status,
            createdLabel: formatDate(c.createdAt, ctx.tenant.timezone),
            rename: renameCampusAction.bind(null, slug, c.id),
            toggle: setCampusStatusAction.bind(
              null,
              slug,
              c.id,
              c.status === "active" ? "archived" : "active",
            ),
          }))}
        />
      </div>
      {canManage && (
        <div className="max-w-xl">
          <AddCampusForm
            action={addCampusAction.bind(null, slug)}
            disabledReason={
              atLimit
                ? `Your plan allows ${usage.maxCampuses} active ${usage.maxCampuses === 1 ? "campus" : "campuses"}. Archive one or contact EduBridge to change your plan.`
                : undefined
            }
          />
        </div>
      )}
    </div>
  );
}

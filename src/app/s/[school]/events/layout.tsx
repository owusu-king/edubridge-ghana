import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { GroupHeader } from "@/components/shell/group-header";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export default async function EventsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "events.view")) notFound();
  const slug = ctx.tenant.slug;
  return (
    <div className="space-y-6">
      <GroupHeader group="Communication" slug={slug} access={ctx} />
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { SectionNav } from "@/components/ui/sub-nav";
import { settingsGroups } from "@/components/shell/navigation";
import { requireTenant } from "@/web/auth";

export default async function SettingsLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const groups = settingsGroups(ctx.tenant.slug, ctx);
  if (groups.length === 0) notFound();
  return (
    <div className="space-y-8">
      <div className="space-y-6">
        <PageHeader title="Settings" description="School profile and configuration." bordered={false} />
        {/* A few tabs by what is being set (2026-12-02); a tab's pages show when the pointer rests on it. */}
        <SectionNav label="Settings" groups={groups} />
      </div>
      {children}
    </div>
  );
}

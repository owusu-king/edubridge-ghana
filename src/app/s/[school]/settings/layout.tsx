import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { SectionNav } from "@/components/ui/sub-nav";
import { settingsPages } from "@/components/shell/navigation";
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
  const pages = settingsPages(ctx.tenant.slug, ctx);
  if (pages.length === 0) notFound();
  return (
    <div className="space-y-6">
      <div className="space-y-6">
        <PageHeader title="Settings" />
        {/* The pages set most as tabs, the rest under More (2026-12-29). */}
        <SectionNav label="Settings" pages={pages} />
      </div>
      {children}
    </div>
  );
}

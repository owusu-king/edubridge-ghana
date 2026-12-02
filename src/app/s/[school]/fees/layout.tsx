import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/layout";
import { SectionNav } from "@/components/ui/sub-nav";
import { feesGroups } from "@/components/shell/navigation";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";

export default async function FeesLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "fees.view")) notFound();
  const slug = ctx.tenant.slug;
  return (
    <div className="space-y-8">
      <div className="space-y-6 print:hidden">
        <PageHeader
          title="Fees"
          description="Fee structures, billing, payments and balances."
          bordered={false}
        />
        {/* Five tabs by what the accountant is doing (2026-12-01); every page keeps its address. */}
        <SectionNav label="Fees" groups={feesGroups(slug, ctx)} />
      </div>
      {children}
    </div>
  );
}

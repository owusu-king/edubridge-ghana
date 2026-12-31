import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { Alert } from "@/components/ui/alert";
import { PageHeader } from "@/components/ui/layout";
import { SubNav } from "@/components/ui/sub-nav";
import { allowed } from "@/server/authz/permissions";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";

export default async function PayrollLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ school: string }>;
}) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const staffView = allowed(ctx, "payroll.view");
  if (!staffView && !allowed(ctx, "payroll.own")) notFound();
  const slug = ctx.tenant.slug;
  const readOnly = ctx.modules.payroll?.state === "read_only";
  return (
    <div className="space-y-6">
      <PageHeader
        title={staffView ? "Payroll" : "Payslips"}
        description={staffView ? "A record only: EduBridge does not pay anyone." : ""}
      />
      {readOnly && (
        <Alert tone="info">
          Payroll has ended for this school. You can view and export it, but not change it. Ask EduBridge to
          add it again.
        </Alert>
      )}
      {staffView && (
        <SubNav
          label="Payroll"
          items={[
            { label: "Months", href: schoolPath(slug, "payroll") },
            { label: "Salaries", href: schoolPath(slug, "payroll/people") },
            { label: "Components", href: schoolPath(slug, "payroll/components") },
          ]}
        />
      )}
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/layout";

/**
 * Plan has its own page under Administration in the sidebar (2026-12-02; it was a Settings tab, and the old
 * address redirects here: next.config.ts). The page checks who may see it.
 */
export default function PlanLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Plan"
        description="Your EduBridge plan, what it includes, SMS use and invoices."
        bordered={false}
      />
      {children}
    </div>
  );
}

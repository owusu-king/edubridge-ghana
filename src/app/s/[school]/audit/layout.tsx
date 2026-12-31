import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/layout";

/**
 * Audit log has its own page under Administration in the sidebar (2026-12-02; it was a Settings tab, and the old
 * address redirects here: next.config.ts). The page checks who may see it.
 */
export default function AuditLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Newest first. Entries cannot be edited or deleted." />
      {children}
    </div>
  );
}

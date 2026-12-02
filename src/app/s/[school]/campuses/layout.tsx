import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/layout";

/**
 * Campuses has its own page under Administration in the sidebar (2026-12-02; it was a Settings tab, and the old
 * address redirects here: next.config.ts). The page checks who may see it.
 */
export default function CampusesLayout({ children }: { children: ReactNode }) {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Campuses"
        description="The school's sites. Each class belongs to one, and staff can be limited to theirs."
        bordered={false}
      />
      {children}
    </div>
  );
}

import type { ReactNode } from "react";
import { PageHeader } from "@/components/ui/layout";
import { SubNav } from "@/components/ui/sub-nav";
import type { Access } from "@/server/authz/permissions";
import { groupedViews } from "./navigation";

/**
 * The top of the pages behind one sidebar link (Gate: Visitors and Pickup): the link's name and a tab for each page the
 * person may open. With only one, it is named after that page and has no tabs.
 */
export function GroupHeader({
  group,
  slug,
  access,
  description,
}: {
  group: "Communication" | "Gate";
  slug: string;
  access: Access;
  description?: ReactNode;
}) {
  const views = groupedViews(group, slug, access);
  return (
    <div className="space-y-6">
      <PageHeader title={views.length > 1 ? group : (views[0]?.label ?? group)} description={description} />
      {views.length > 1 && <SubNav label={group} items={views} />}
    </div>
  );
}

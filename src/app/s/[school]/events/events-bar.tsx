import type { ReactNode } from "react";
import { PageBar } from "@/components/ui/layout";
import { Views } from "@/components/ui/tabs";
import { schoolPath } from "@/lib/routes";
import { allowed, type Access } from "@/server/authz/permissions";

/** The line over the events pages: the month, the coming and past events as lists, and the consent forms. */
export function EventsBar({
  slug,
  access,
  current,
  actions,
}: {
  slug: string;
  access: Access;
  current: "month" | "coming" | "past" | "forms";
  actions?: ReactNode;
}) {
  const base = schoolPath(slug, "events");
  return (
    <PageBar actions={actions}>
      <Views
        label="Events"
        current={current}
        views={[
          { id: "month", label: "Month", href: base },
          { id: "coming", label: "Coming", href: `${base}?view=list` },
          { id: "past", label: "Past", href: `${base}/past` },
          ...(allowed(access, "consent.view")
            ? [{ id: "forms", label: "Consent forms", href: `${base}/forms` }]
            : []),
        ]}
      />
    </PageBar>
  );
}

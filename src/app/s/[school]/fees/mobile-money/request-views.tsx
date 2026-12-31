import { Views } from "@/components/ui/tabs";
import { schoolPath } from "@/lib/routes";
import type { MobileMoneyFilter } from "@/server/mobile-money/requests";

/** The Mobile Money views: requests, those to review, those waiting, and the daily check against the provider. */
export function MobileMoneyViews({
  slug,
  current,
  toReview,
  differences,
}: {
  slug: string;
  current: MobileMoneyFilter | "reconciliation";
  toReview?: number;
  differences?: number;
}) {
  const path = schoolPath(slug, "fees/mobile-money");
  return (
    <Views
      label="Mobile Money shown"
      current={current}
      views={[
        { id: "all", label: "All", href: path },
        {
          id: "attention",
          label: "Needs review",
          href: `${path}?show=attention`,
          count: toReview || undefined,
        },
        { id: "waiting", label: "Waiting", href: `${path}?show=waiting` },
        {
          id: "reconciliation",
          label: "Daily reconciliation",
          href: `${path}/reconciliation`,
          count: differences || undefined,
        },
      ]}
    />
  );
}

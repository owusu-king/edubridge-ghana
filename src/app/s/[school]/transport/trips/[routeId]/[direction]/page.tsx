import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { DomainError } from "@/server/errors";
import { getTrip } from "@/server/transport/trips";
import { schoolPath } from "@/lib/routes";
import { requireTenant } from "@/web/auth";
import { syncOperationsAction } from "../../../../sync-actions";
import { lookUpCardAction, searchRidersAction } from "../../../actions";
import { TripScreen } from "./trip-screen";

export const metadata: Metadata = { title: "Transport · Trip" };

/**
 * Today's run of a route (TRN-03a, TRN-05): mark each child on the bus and off it, then finish the trip. Kept on
 * the phone by the service worker, so it opens again without a connection.
 */
export default async function TripPage({
  params,
}: {
  params: Promise<{ school: string; routeId: string; direction: string }>;
}) {
  const { school, routeId, direction } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.trips")) notFound();
  const slug = ctx.tenant.slug;
  const trip = await getTrip(db(), ctx, routeId, direction).catch((error: unknown) => {
    if (error instanceof DomainError && error.code === "not_found") notFound();
    throw error;
  });
  return (
    <div className="space-y-6">
      <Link
        href={schoolPath(slug, "transport/trips") as Route}
        className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        All trips today
      </Link>
      <TripScreen
        trip={trip}
        school={slug}
        userId={ctx.userId}
        timeZone={ctx.tenant.timezone}
        basePath={schoolPath(slug, "transport")}
        action={syncOperationsAction}
        search={searchRidersAction.bind(null, slug)}
        lookUpCard={lookUpCardAction.bind(null, slug)}
      />
    </div>
  );
}

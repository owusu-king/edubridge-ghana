import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bus } from "lucide-react";
import { Badge, StatusText } from "@/components/ui/badge";
import { EmptyState, Section } from "@/components/ui/layout";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listRoutes } from "@/server/transport/setup";
import { listTrips, type TripSummary } from "@/server/transport/trip-office";
import { formatCalendarDate, formatTime, todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { TRIP_DIRECTIONS, TRIP_DIRECTION_LABELS } from "@/lib/transport";
import { requireTenant } from "@/web/auth";
import { syncOperationsAction } from "../../sync-actions";
import { TripsWaiting } from "./waiting-marks";

export const metadata: Metadata = { title: "Transport · Trips" };

/**
 * Today's trips, for staff on the bus to open (kept on the phone for no connection), and for the office the trips
 * not confirmed as finished (TRN-08) and those of the last days.
 */
export default async function TransportTripsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  const rides = allowed(ctx, "transport.trips");
  const office = allowed(ctx, "transport.records");
  if (!rides && !office) notFound();
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  const today = todayIn(tz);
  const [routes, trips] = await Promise.all([
    listRoutes(db(), ctx),
    listTrips(db(), ctx, office ? { limit: 40 } : { todayOnly: true }),
  ]);
  const active = routes.filter((r) => r.status === "active");
  const attention = trips.filter((t) => t.notConfirmed || (office && t.toMatch > 0));
  const recent = trips.filter((t) => t.onDate !== today || !rides);

  return (
    <div className="space-y-10">
      {rides && <TripsWaiting school={slug} userId={ctx.userId} action={syncOperationsAction} />}

      {office && attention.length > 0 && (
        <Section
          title="To check"
          description="Not confirmed means nobody has said the bus is empty yet. The phone may only be without a connection: ask the staff or the driver."
        >
          <TripList trips={attention} slug={slug} timeZone={tz} />
        </Section>
      )}

      {rides &&
        (active.length === 0 ? (
          <EmptyState
            icon={<Bus />}
            title="No routes"
            description="Routes appear here once the office has set them up."
          />
        ) : (
          <Section
            title="Today"
            description={`${formatCalendarDate(today)}. Open a trip before you leave: it then works without a connection.`}
          >
            <ul className="divide-y divide-line border-y border-line">
              {active.map((r) => (
                <li key={r.id} className="grid gap-3 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
                  <span className="text-base font-medium text-ink">{r.name}</span>
                  <span className="grid grid-cols-2 gap-3">
                    {TRIP_DIRECTIONS.map((d) => {
                      const trip = trips.find(
                        (t) => t.routeId === r.id && t.onDate === today && t.direction === d,
                      );
                      return (
                        <Link
                          key={d}
                          href={schoolPath(slug, `transport/trips/${r.id}/${d}`) as Route}
                          prefetch={false}
                          aria-label={`${r.name}, ${TRIP_DIRECTION_LABELS[d].toLowerCase()}`}
                          className="block rounded-lg border border-line bg-surface px-4 py-3 transition-colors hover:border-line-strong hover:bg-subtle"
                        >
                          <span className="block text-base text-accent">{TRIP_DIRECTION_LABELS[d]}</span>
                          <span className="mt-0.5 block text-sm text-ink-3">
                            <RunStatus trip={trip} timeZone={tz} />
                          </span>
                        </Link>
                      );
                    })}
                  </span>
                </li>
              ))}
            </ul>
          </Section>
        ))}

      {office && recent.length > 0 && (
        <Section title="Recent trips">
          <TripList trips={recent} slug={slug} timeZone={tz} />
        </Section>
      )}
      {office && !rides && trips.length === 0 && (
        <EmptyState
          icon={<Bus />}
          title="No trips yet"
          description="Trips appear here once staff mark children on the bus."
        />
      )}
    </div>
  );
}

function RunStatus({ trip, timeZone }: { trip: TripSummary | undefined; timeZone: string }) {
  if (!trip || trip.boarded === 0) return "Not started";
  if (trip.finishedAt) return `Finished ${formatTime(trip.finishedAt, timeZone)}`;
  return `${trip.boarded - trip.off} on the bus, ${trip.off} off`;
}

function TripList({ trips, slug, timeZone }: { trips: TripSummary[]; slug: string; timeZone: string }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {trips.map((t) => (
        <li key={t.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
          <span className="min-w-0">
            <Link
              href={schoolPath(slug, `transport/trips/history/${t.id}`) as Route}
              className="text-base font-medium text-accent hover:underline"
            >
              {t.route} · {TRIP_DIRECTION_LABELS[t.direction]}
            </Link>
            <span className="block text-sm text-ink-3 tabular-nums">
              {[
                formatCalendarDate(t.onDate),
                `${t.boarded} on, ${t.off} off`,
                t.extra > 0 && `${t.extra} extra`,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          <span className="flex flex-wrap items-center gap-3 text-sm">
            {t.toMatch > 0 && (
              <Badge tone="caution">
                {t.toMatch} {t.toMatch === 1 ? "name" : "names"} to match
              </Badge>
            )}
            {t.blockedCards > 0 && (
              <Badge tone="caution">
                {t.blockedCards} blocked {t.blockedCards === 1 ? "card" : "cards"} used
              </Badge>
            )}
            {t.notConfirmed ? (
              <StatusText tone="critical">
                {t.finishedAt ? "Child still marked on the bus" : "Not confirmed as finished"}
              </StatusText>
            ) : t.finishedAt ? (
              <span className="text-ink-2">Finished {formatTime(t.finishedAt, timeZone)}</span>
            ) : (
              <span className="text-ink-3">Not finished</span>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ActionButton } from "@/components/ui/action-forms";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { Section } from "@/components/ui/layout";
import { Table, TableFrame, TBody, TD, TH, THead, TR } from "@/components/ui/table";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listAssignableStudents } from "@/server/transport/assignments";
import { getTripRecord, type TripRecordMark } from "@/server/transport/trip-office";
import { formatCalendarDate, formatTime } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import {
  MARK_CANCEL_REASON_LABELS,
  MARK_METHOD_LABELS,
  TRIP_DIRECTION_LABELS,
  type MarkMethod,
} from "@/lib/transport";
import { requireTenant } from "@/web/auth";
import {
  cancelMarkAction,
  confirmFinishedAction,
  matchRiderAction,
  recordLeftAction,
} from "../../../actions";
import { MarkActions } from "./mark-actions";

export const metadata: Metadata = { title: "Transport · Trip record" };

/** One trip as it was recorded, for the office to check and put right (TRN-06, TRN-08, TRN-09). */
export default async function TripRecordPage({
  params,
}: {
  params: Promise<{ school: string; tripId: string }>;
}) {
  const { school, tripId } = await params;
  const { ctx } = await requireTenant(school);
  if (!allowed(ctx, "transport.records")) notFound();
  const slug = ctx.tenant.slug;
  const tz = ctx.tenant.timezone;
  const manage = allowed(ctx, "transport.manage");
  const trip = await getTripRecord(db(), ctx, tripId);
  if (!trip) notFound();
  const kept = trip.marks.filter((m) => !m.cancelledAt);
  const cancelled = trip.marks.filter((m) => m.cancelledAt);
  const aboard = kept.filter((m) => !m.leftAt);
  const blocked = kept.filter((m) => m.blockedCard);
  const students = manage && kept.some((m) => !m.studentId) ? await listAssignableStudents(db(), ctx) : [];
  const at = (m: Date, received: Date, method: MarkMethod) => (
    <>
      <span className="tabular-nums">{formatTime(m, tz)}</span>
      {method !== "name" && <span className="text-sm text-ink-3"> · {MARK_METHOD_LABELS[method]}</span>}
      {received.getTime() - m.getTime() > 60_000 && (
        <span className="block text-sm text-ink-3">
          reached EduBridge {arrival(received, trip.onDate, tz)}
        </span>
      )}
    </>
  );

  return (
    <div className="space-y-8">
      <Link
        href={schoolPath(slug, "transport/trips") as Route}
        className="inline-flex items-center gap-1.5 text-sm text-accent hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-4" />
        Trips
      </Link>
      <Section
        title={`${trip.route} · ${TRIP_DIRECTION_LABELS[trip.direction]}`}
        description={[
          formatCalendarDate(trip.onDate),
          trip.vehicle,
          `${kept.length} on, ${kept.length - aboard.length} off`,
        ]
          .filter(Boolean)
          .join(" · ")}
        aside={
          manage && !trip.finishedAt && kept.length > 0 && aboard.length === 0 ? (
            <ActionButton
              action={confirmFinishedAction.bind(null, slug, trip.id)}
              label="Confirm the bus was empty"
              variant="primary"
            />
          ) : undefined
        }
      >
        {trip.finishedAt ? (
          <p className="text-base text-ink">
            Finished at {formatTime(trip.finishedAt, tz)} by {trip.finishedBy}, who confirmed the bus was
            empty.
          </p>
        ) : (
          kept.length > 0 && <p className="text-base text-ink">Not confirmed as finished.</p>
        )}
        {aboard.length > 0 && (
          <Alert tone="critical">
            Still marked on the bus: {aboard.map((m) => m.name).join(", ")}. Check with the staff or the
            driver where {aboard.length === 1 ? "this child is" : "these children are"}
            {manage ? ", then record when they got off, or cancel a mark made by mistake." : "."}
          </Alert>
        )}
        {blocked.length > 0 && (
          <Alert tone="critical">
            A blocked card was used for {blocked.map((m) => m.name).join(", ")}. The{" "}
            {blocked.length === 1 ? "mark was" : "marks were"} kept in case the child was on the bus. Check
            with the staff who had the card
            {manage ? ", and cancel the mark if it was not the child." : "."}
          </Alert>
        )}
        {kept.length > 0 && (
          <TableFrame>
            <Table>
              <caption className="sr-only">Children on this trip</caption>
              <THead>
                <tr>
                  <TH>Child</TH>
                  <TH className="hidden sm:table-cell">Got on</TH>
                  <TH className="hidden sm:table-cell">Got off</TH>
                  <TH className="hidden md:table-cell">Marked by</TH>
                  {manage && (
                    <TH>
                      <span className="sr-only">Actions</span>
                    </TH>
                  )}
                </tr>
              </THead>
              <TBody>
                {kept.map((m) => (
                  <TR key={m.id}>
                    <TD>
                      <span className="font-medium text-ink">{m.name}</span>
                      <span className="block text-sm text-ink-3">{note(m)}</span>
                      <span className="mt-1 block text-sm text-ink-2 sm:hidden">
                        On {formatTime(m.boardedAt, tz)}
                        {m.boardedMethod !== "name" && ` (${MARK_METHOD_LABELS[m.boardedMethod]})`},{" "}
                        {m.leftAt ? (
                          `off ${formatTime(m.leftAt, tz)}${m.leftMethod !== "name" ? ` (${MARK_METHOD_LABELS[m.leftMethod!]})` : ""}`
                        ) : (
                          <span className="text-critical">still on</span>
                        )}
                      </span>
                    </TD>
                    <TD className="hidden sm:table-cell">{at(m.boardedAt, m.receivedAt, m.boardedMethod)}</TD>
                    <TD className="hidden sm:table-cell">
                      {m.leftAt ? (
                        at(m.leftAt, m.leftReceivedAt!, m.leftMethod!)
                      ) : (
                        <StatusText tone="critical">Still on</StatusText>
                      )}
                    </TD>
                    <TD className="hidden md:table-cell">
                      {[...new Set([m.boardedBy, m.leftBy].filter(Boolean))].join(", ")}
                    </TD>
                    {manage && (
                      <TD className="text-right">
                        <MarkActions
                          name={m.name}
                          matched={!!m.studentId}
                          off={!!m.leftAt}
                          students={students}
                          cancel={cancelMarkAction.bind(null, slug, trip.id, m.id)}
                          left={recordLeftAction.bind(null, slug, trip.id, m.id)}
                          match={matchRiderAction.bind(null, slug, trip.id, m.id)}
                        />
                      </TD>
                    )}
                  </TR>
                ))}
              </TBody>
            </Table>
          </TableFrame>
        )}
      </Section>

      {cancelled.length > 0 && (
        <Section
          title="Cancelled marks"
          description="Kept as they were made, with who cancelled them and why."
        >
          <ul className="divide-y divide-line border-y border-line">
            {cancelled.map((m) => (
              <li key={m.id} className="py-3 text-base text-ink">
                {m.name}
                <span className="block text-sm text-ink-3">
                  On {formatTime(m.boardedAt, tz)}
                  {m.leftAt && `, off ${formatTime(m.leftAt, tz)}`}. Cancelled{" "}
                  {arrival(m.cancelledAt!, trip.onDate, tz)} by {m.cancelledBy}:{" "}
                  {m.cancelNote ?? MARK_CANCEL_REASON_LABELS[m.cancelReason!].toLowerCase()}.
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function note(m: TripRecordMark) {
  if (!m.studentId) return "Name typed on the bus, not matched to a student yet";
  return [
    m.className,
    m.leftSchool && "No longer at the school",
    m.extra && "Not usually on this trip",
    m.typedName && `typed as “${m.typedName}”`,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** "at 07:40", with the day when it was not the trip's own. */
function arrival(when: Date, tripDate: string, timeZone: string) {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone }).format(when);
  return `${day === tripDate ? "" : `${formatCalendarDate(day)} `}at ${formatTime(when, timeZone)}`;
}

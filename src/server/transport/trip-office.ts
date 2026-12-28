import "server-only";
import { and, asc, desc, eq, isNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { addDays } from "../../lib/attendance";
import { localToUtc, todayIn } from "../../lib/format";
import {
  TIME_OF_DAY,
  TRIP_DAYS_KEPT,
  type MarkCancelReason,
  type MarkMethod,
  type TripDirection,
} from "../../lib/transport";
import { ENROLLED_STATUSES } from "../../lib/students";
import { recordAudit } from "../audit/record";
import { assertAllowed } from "../authz/permissions";
import type { Database, Queryable, Transaction } from "../db/client";
import { withTenant } from "../db/context";
import {
  classes,
  enrolments,
  studentCards,
  students,
  tenants,
  transportRoutes,
  transportTripMarks,
  transportTrips,
  transportVehicles,
  users,
} from "../db/schema";
import { moduleActive } from "../entitlements/service";
import { DomainError } from "../errors";
import { enqueue } from "../notifications/outbox";
import { staffDevicesFor } from "../notifications/staff-push";
import { fullName } from "../students/service";
import type { TenantContext } from "../tenancy/service";
import { currentTermId, readTransportSettings, scopeOf } from "./setup";
import {
  cancelMark,
  cancelSchema,
  finishTrip,
  lockTrip,
  markOff,
  riderStop,
  type Mark,
  type Trip,
} from "./trips";

/**
 * What the office sees and does about trips: which are not confirmed as finished (TRN-08), what was marked and by
 * whom, and putting right afterwards what could not be done on the bus: a mistake (TRN-06), a child marked on but
 * never off, a typed name (TRN-09). Marks are never changed, only added to or cancelled once.
 */

const UUID = z.string().uuid();
const notFound = () => new DomainError("not_found", "Trip not found.");

// ——— Trips not confirmed as finished (TRN-08) ———

type FinishTimes = { morningFinishBy: string | null; afternoonFinishBy: string | null };

/**
 * Trips (alias `t`) of the last days that carried a child and need someone to look: not finished by the school's
 * time, or finished while a child is still marked on the bus (a mark that reached EduBridge late). It means "not
 * confirmed", not "left on the bus": the phone may only be without a connection.
 */
function notConfirmed(timezone: string, times: FinishTimes, now: Date): SQL {
  const today = todayIn(timezone, now);
  const clock = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: timezone,
  }).format(now);
  const due = (direction: TripDirection, by: string | null) =>
    by === null ? sql`false` : sql`(t.direction = ${direction} and (t.on_date < ${today} or ${clock >= by}))`;
  return sql`t.on_date between ${addDays(today, -TRIP_DAYS_KEPT)} and ${today} and (
    (t.finished_at is null
      and (${due("to_school", times.morningFinishBy)} or ${due("from_school", times.afternoonFinishBy)})
      and exists (select 1 from transport_trip_marks m where m.trip_id = t.id and m.cancelled_at is null))
    or (t.finished_at is not null
      and exists (select 1 from transport_trip_marks m where m.trip_id = t.id and m.cancelled_at is null and m.left_at is null)))`;
}

/** How many trips are not confirmed as finished, for the Command Center. */
export async function countTripsNotConfirmed(tx: Queryable, ctx: TenantContext, now = new Date()) {
  const times = await readTransportSettings(tx, ctx.tenant.id);
  const { rows } = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from transport_trips t
    where t.tenant_id = ${ctx.tenant.id} and ${notConfirmed(ctx.tenant.timezone, times, now)}`);
  return rows[0]?.n ?? 0;
}

/**
 * Tells the office, once for each trip, that it is not confirmed as finished. Staff who manage transport and have
 * notifications on get one that names no child or route; the Command Center and Trips show the rest. Worker, every
 * few minutes.
 */
export async function runTripAlerts(
  database: Database,
  now = new Date(),
): Promise<{ trips: number; push: number }> {
  const schools = await database
    .select({ id: tenants.id, name: tenants.name, slug: tenants.slug, timezone: tenants.timezone })
    .from(tenants)
    .where(and(eq(tenants.status, "active"), eq(tenants.isDemo, false)));
  const total = { trips: 0, push: 0 };
  for (const school of schools)
    await withTenant(database, { tenantId: school.id, userId: "" }, async (tx) => {
      const times = await readTransportSettings(tx, school.id);
      const { rows } = await tx.execute<{ id: string }>(sql`
        select t.id from transport_trips t
        where t.tenant_id = ${school.id} and t.alerted_at is null and ${notConfirmed(school.timezone, times, now)}
        for update skip locked`);
      if (!rows.length || !(await moduleActive(tx, school.id, "transport", now))) return;
      const devices = await staffDevicesFor(tx, school.id, "transport.manage", now);
      for (const trip of rows) {
        await tx.update(transportTrips).set({ alertedAt: now }).where(eq(transportTrips.id, trip.id));
        for (const device of devices)
          await enqueue(tx, {
            channel: "push",
            recipient: device,
            template: "staff_transport_push",
            payload: { schoolName: school.name, schoolSlug: school.slug },
            idempotencyKey: `trip-alert:${trip.id}:${now.toISOString()}:${device}`,
          });
        total.trips++;
        total.push += devices.length;
      }
    });
  return total;
}

// ——— Lists ———

export interface TripSummary {
  id: string;
  routeId: string;
  route: string;
  onDate: string;
  direction: TripDirection;
  /** Children marked on, and of those, off again. */
  boarded: number;
  off: number;
  extra: number;
  /** Typed names still to match to a student. */
  toMatch: number;
  /** Children marked with a card that was already blocked (TAP-04): someone should check who had it. */
  blockedCards: number;
  finishedAt: Date | null;
  notConfirmed: boolean;
}

/** The school's trips, newest first. Staff on the bus (`today` only) see how each of today's runs stands. */
export async function listTrips(
  database: Database,
  ctx: TenantContext,
  { todayOnly = false, limit = 30 }: { todayOnly?: boolean; limit?: number } = {},
): Promise<TripSummary[]> {
  assertAllowed(ctx, todayOnly ? "transport.trips" : "transport.records");
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const now = new Date();
    const times = await readTransportSettings(tx, ctx.tenant.id);
    const { rows } = await tx.execute<{
      id: string;
      route_id: string;
      route: string;
      on_date: string;
      direction: TripDirection;
      boarded: number;
      off: number;
      extra: number;
      to_match: number;
      blocked_cards: number;
      finished_at: string | null;
      not_confirmed: boolean;
    }>(sql`
      select t.id, t.route_id, r.name::text as route, t.on_date::text, t.direction,
        count(m.id)::int as boarded,
        count(m.id) filter (where m.left_at is not null)::int as off,
        count(m.id) filter (where m.extra)::int as extra,
        count(m.id) filter (where m.student_id is null)::int as to_match,
        count(m.id) filter (where exists (select 1 from student_cards c where
          (c.id = m.boarded_card_id and c.blocked_at <= m.boarded_at)
          or (c.id = m.left_card_id and c.blocked_at <= m.left_at)))::int as blocked_cards,
        t.finished_at, (${notConfirmed(ctx.tenant.timezone, times, now)}) as not_confirmed
      from transport_trips t
      join transport_routes r on r.id = t.route_id
      left join transport_trip_marks m on m.trip_id = t.id and m.cancelled_at is null
      where t.tenant_id = ${ctx.tenant.id}
        and ${todayOnly ? sql`t.on_date = ${todayIn(ctx.tenant.timezone, now)}` : sql`true`}
      group by t.id, r.name
      order by t.on_date desc, r.name, t.direction desc
      limit ${limit}`);
    return rows.map((r) => ({
      id: r.id,
      routeId: r.route_id,
      route: r.route,
      onDate: r.on_date,
      direction: r.direction,
      boarded: r.boarded,
      off: r.off,
      extra: r.extra,
      toMatch: r.to_match,
      blockedCards: r.blocked_cards,
      finishedAt: r.finished_at ? new Date(r.finished_at) : null,
      notConfirmed: r.not_confirmed,
    }));
  });
}

export interface TripRecordMark {
  id: string;
  studentId: string | null;
  name: string;
  /** What staff typed on the bus, when the office has matched it to a student. */
  typedName: string | null;
  className: string | null;
  extra: boolean;
  boardedAt: Date;
  boardedBy: string;
  receivedAt: Date;
  leftAt: Date | null;
  leftBy: string | null;
  leftReceivedAt: Date | null;
  boardedMethod: MarkMethod;
  leftMethod: MarkMethod | null;
  /** A card already blocked when it was read (TAP-04). */
  blockedCard: boolean;
  /** The student is no longer at the school. */
  leftSchool: boolean;
  cancelledAt: Date | null;
  cancelledBy: string | null;
  cancelReason: MarkCancelReason | null;
  cancelNote: string | null;
}

export interface TripRecord {
  id: string;
  route: string;
  vehicle: string | null;
  onDate: string;
  direction: TripDirection;
  finishedAt: Date | null;
  finishedBy: string | null;
  marks: TripRecordMark[];
}

/** One trip as it was recorded, cancelled marks included. */
export async function getTripRecord(
  database: Database,
  ctx: TenantContext,
  tripId: string,
): Promise<TripRecord | null> {
  assertAllowed(ctx, "transport.records");
  if (!UUID.safeParse(tripId).success) return null;
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const finisher = alias(users, "finished_by");
    const [trip] = await tx
      .select({
        t: transportTrips,
        route: transportRoutes.name,
        vehicle: transportVehicles.name,
        finishedBy: finisher.name,
      })
      .from(transportTrips)
      .innerJoin(transportRoutes, eq(transportRoutes.id, transportTrips.routeId))
      .leftJoin(transportVehicles, eq(transportVehicles.id, transportTrips.vehicleId))
      .leftJoin(finisher, eq(finisher.id, transportTrips.finishedByUserId))
      .where(and(eq(transportTrips.tenantId, ctx.tenant.id), eq(transportTrips.id, tripId)));
    if (!trip) return null;
    const termId = await currentTermId(tx, ctx.tenant.id);
    const on = alias(users, "on_by");
    const off = alias(users, "off_by");
    const cancelled = alias(users, "cancelled_by");
    const onCard = alias(studentCards, "on_card");
    const offCard = alias(studentCards, "off_card");
    const rows = await tx
      .select({
        m: transportTripMarks,
        s: students,
        className: classes.name,
        boardedBy: on.name,
        leftBy: off.name,
        cancelledBy: cancelled.name,
        onBlocked: onCard.blockedAt,
        offBlocked: offCard.blockedAt,
      })
      .from(transportTripMarks)
      .innerJoin(on, eq(on.id, transportTripMarks.boardedByUserId))
      .leftJoin(off, eq(off.id, transportTripMarks.leftByUserId))
      .leftJoin(cancelled, eq(cancelled.id, transportTripMarks.cancelledByUserId))
      .leftJoin(students, eq(students.id, transportTripMarks.studentId))
      .leftJoin(onCard, eq(onCard.id, transportTripMarks.boardedCardId))
      .leftJoin(offCard, eq(offCard.id, transportTripMarks.leftCardId))
      .leftJoin(
        enrolments,
        and(
          eq(enrolments.studentId, transportTripMarks.studentId),
          termId ? eq(enrolments.termId, termId) : sql`false`,
        ),
      )
      .leftJoin(classes, eq(classes.id, enrolments.classId))
      .where(and(eq(transportTripMarks.tenantId, ctx.tenant.id), eq(transportTripMarks.tripId, tripId)))
      .orderBy(asc(transportTripMarks.boardedAt), desc(transportTripMarks.cancelledAt));
    return {
      id: trip.t.id,
      route: trip.route,
      vehicle: trip.vehicle,
      onDate: trip.t.onDate,
      direction: trip.t.direction,
      finishedAt: trip.t.finishedAt,
      finishedBy: trip.finishedBy,
      marks: rows.map((r) => ({
        id: r.m.id,
        studentId: r.m.studentId,
        name: r.s ? fullName(r.s) : r.m.riderName!,
        typedName: r.s ? r.m.riderName : null,
        className: r.className,
        extra: r.m.extra,
        boardedAt: r.m.boardedAt,
        boardedBy: r.boardedBy,
        receivedAt: r.m.receivedAt,
        leftAt: r.m.leftAt,
        leftBy: r.leftBy,
        leftReceivedAt: r.m.leftReceivedAt,
        boardedMethod: r.m.boardedMethod,
        leftMethod: r.m.leftMethod,
        leftSchool: !!r.s && !ENROLLED_STATUSES.includes(r.s.status),
        blockedCard:
          (!!r.onBlocked && r.onBlocked <= r.m.boardedAt) ||
          (!!r.offBlocked && !!r.m.leftAt && r.offBlocked <= r.m.leftAt),
        cancelledAt: r.m.cancelledAt,
        cancelledBy: r.cancelledBy,
        cancelReason: r.m.cancelReason,
        cancelNote: r.m.cancelNote,
      })),
    };
  });
}

// ——— Putting a trip right afterwards ———

/** Opens one mark of a trip for the office to correct, with the trip held. */
async function withMark<T>(
  database: Database,
  ctx: TenantContext,
  markId: string,
  work: (tx: Transaction, trip: Trip, mark: Mark) => Promise<T>,
): Promise<T> {
  assertAllowed(ctx, "transport.manage");
  if (!UUID.safeParse(markId).success) throw notFound();
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const find = and(eq(transportTripMarks.tenantId, ctx.tenant.id), eq(transportTripMarks.id, markId));
    const [at] = await tx.select({ tripId: transportTripMarks.tripId }).from(transportTripMarks).where(find);
    if (!at) throw notFound();
    const trip = await lockTrip(tx, ctx, at.tripId);
    // Read again now the trip is held: someone may have changed the mark meanwhile.
    const [mark] = await tx.select().from(transportTripMarks).where(find);
    if (mark!.cancelledAt)
      throw new DomainError("already_cancelled", "This mark has already been cancelled.");
    return work(tx, trip, mark!);
  });
}

/** Cancels a mark made by mistake, on any day (TRN-06). */
export async function cancelTripMark(
  database: Database,
  ctx: TenantContext,
  markId: string,
  input: Record<string, unknown>,
): Promise<void> {
  const data = cancelSchema.parse(input);
  await withMark(database, ctx, markId, (tx, trip, mark) =>
    cancelMark(tx, ctx, trip, mark, data, new Date()),
  );
}

/** Records when a child got off, for one marked on the bus and never off it (e.g. the phone's battery died). */
export async function recordLeft(
  database: Database,
  ctx: TenantContext,
  markId: string,
  input: Record<string, unknown>,
): Promise<void> {
  const { time } = z
    .object({ time: z.string({ message: "Enter a time." }).regex(TIME_OF_DAY, "Enter a time, e.g. 07:20.") })
    .parse(input);
  await withMark(database, ctx, markId, async (tx, trip, mark) => {
    if (mark.leftAt) throw new DomainError("already_off", "This child is already marked as off the bus.");
    const now = new Date();
    const typed = localToUtc(`${trip.onDate}T${time}`, ctx.tenant.timezone);
    if (typed > now) throw new DomainError("time_in_future", "This time has not come yet.", "time");
    // The time typed has no seconds: the same minute as getting on is not before it.
    if (typed.getTime() + 60_000 <= mark.boardedAt.getTime())
      throw new DomainError("before_boarding", "This is before the child got on the bus.", "time");
    await markOff(tx, ctx, mark, typed < mark.boardedAt ? mark.boardedAt : typed, now);
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "transport.left_recorded",
      entityType: "transport_trip",
      entityId: trip.id,
      metadata: { studentId: mark.studentId, time },
    });
  });
}

/** Says which student a name typed on the bus was (TRN-09). Once; the typed name is kept beside it. */
export async function matchRider(
  database: Database,
  ctx: TenantContext,
  markId: string,
  input: Record<string, unknown>,
): Promise<void> {
  const { studentId } = z
    .object({ studentId: z.string({ message: "Choose a student." }).uuid("Choose a student.") })
    .parse(input);
  await withMark(database, ctx, markId, async (tx, trip, mark) => {
    if (mark.studentId) throw new DomainError("already_matched", "This name has already been matched.");
    const [student] = await tx
      .select()
      .from(students)
      .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, studentId)));
    if (!student) throw new DomainError("not_found", "Choose a student.", "studentId");
    const [other] = await tx
      .select({ id: transportTripMarks.id })
      .from(transportTripMarks)
      .where(
        and(
          eq(transportTripMarks.tripId, trip.id),
          eq(transportTripMarks.studentId, studentId),
          isNull(transportTripMarks.cancelledAt),
        ),
      );
    if (other)
      throw new DomainError(
        "already_marked",
        `${fullName(student)} is already marked on this trip. If this is the same child, cancel this mark.`,
        "studentId",
      );
    await tx
      .update(transportTripMarks)
      .set({
        studentId,
        matchedAt: new Date(),
        matchedByUserId: ctx.userId,
        extra: !(await riderStop(tx, ctx, trip, studentId)),
      })
      .where(eq(transportTripMarks.id, mark.id));
    await recordAudit(tx, {
      tenantId: ctx.tenant.id,
      actorUserId: ctx.userId,
      action: "transport.rider_matched",
      entityType: "transport_trip",
      entityId: trip.id,
      metadata: { studentId },
    });
  });
}

/** The office confirms a trip is over, having checked with the staff or driver that the bus is empty. */
export async function confirmTripFinished(
  database: Database,
  ctx: TenantContext,
  tripId: string,
): Promise<void> {
  assertAllowed(ctx, "transport.manage");
  if (!UUID.safeParse(tripId).success) throw notFound();
  await withTenant(database, scopeOf(ctx), async (tx) => {
    const trip = await lockTrip(tx, ctx, tripId);
    if (trip.finishedAt) throw new DomainError("already_finished", "This trip is already finished.");
    await finishTrip(tx, ctx, trip, new Date());
  });
}

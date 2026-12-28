import "server-only";
import { and, asc, desc, eq, gte, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { addDays } from "../../lib/attendance";
import { CARD_HASH } from "../../lib/cards";
import { todayIn } from "../../lib/format";
import { ENROLLED_STATUSES } from "../../lib/students";
import {
  LATE_MARK_MINUTES,
  MARK_CANCEL_REASONS,
  MARK_METHODS,
  ridesOn,
  TRIP_DAYS_KEPT,
  TRIP_DIRECTIONS,
  tripState,
  type MarkMethod,
  type RideDirection,
  type TripDirection,
  type TripRider,
  type TripView,
} from "../../lib/transport";
import { recordAudit } from "../audit/record";
import { cardOfStudent, findCard, readCardHashes, type FoundCard } from "../cards/lookup";
import { assertAllowed } from "../authz/permissions";
import type { Database, Transaction } from "../db/client";
import { withTenant } from "../db/context";
import {
  classes,
  enrolments,
  guardians,
  studentGuardians,
  students,
  transportAssignments,
  transportRoutes,
  transportStops,
  transportTripMarks,
  transportTrips,
  transportVehicles,
  users,
} from "../db/schema";
import { DomainError, PG_UNIQUE_VIOLATION, pgErrorCode } from "../errors";
import { readStoredFile } from "../files/service";
import { enqueue } from "../notifications/outbox";
import { pushSubscriptionsFor } from "../parents/push";
import { fullName } from "../students/service";
import type { TenantContext } from "../tenancy/service";
import { readAssignments } from "./assignments";
import { currentTermId, readTransportSettings, scopeOf } from "./setup";

/**
 * Trips from the bus (TRN-03, TRN-05 to TRN-11): staff mark each child on the bus and, later, off it, for a route,
 * a day and a direction, then finish the trip once they have walked through the bus and it is empty. Everything
 * done on the bus comes through `applyTripAction` with the time it was done, so it works the same with and without
 * a connection (sync kind "transport.trip"). A child who is really aboard is always recorded: one who is not on the
 * route is kept as an extra rider, one who cannot be found as a typed name for the office to match.
 *
 * Marks are never changed: a mistake is cancelled once and kept (database). Families get a push notification that
 * says only that there is a bus update (TRN-03b); the parent view shows what happened. No location is recorded.
 * What the office does afterwards is in ./trip-office.
 */

const UUID = z.string().uuid();
/** Phones' clocks differ a little; a mark this far ahead is taken as made now. */
const CLOCK_SLACK_MS = 5 * 60_000;

export type Mark = typeof transportTripMarks.$inferSelect;
export type Trip = typeof transportTrips.$inferSelect;

const tripDirection = (value: string): TripDirection => {
  if (!(TRIP_DIRECTIONS as readonly string[]).includes(value))
    throw new DomainError("not_found", "Choose morning or afternoon.");
  return value as TripDirection;
};

async function loadRoute(tx: Transaction, ctx: TenantContext, routeId: string, activeOnly: boolean) {
  if (!UUID.safeParse(routeId).success) throw new DomainError("not_found", "Route not found.");
  const [route] = await tx
    .select({
      id: transportRoutes.id,
      name: transportRoutes.name,
      vehicleId: transportRoutes.vehicleId,
      vehicle: transportVehicles.name,
      driver: transportVehicles.driverName,
    })
    .from(transportRoutes)
    .leftJoin(transportVehicles, eq(transportVehicles.id, transportRoutes.vehicleId))
    .where(
      and(
        eq(transportRoutes.tenantId, ctx.tenant.id),
        eq(transportRoutes.id, routeId),
        activeOnly ? eq(transportRoutes.status, "active") : undefined,
      ),
    );
  if (!route) throw new DomainError("not_found", "Route not found.");
  return route;
}

const runOf = (ctx: TenantContext, routeId: string, date: string, direction: TripDirection) =>
  and(
    eq(transportTrips.tenantId, ctx.tenant.id),
    eq(transportTrips.routeId, routeId),
    eq(transportTrips.onDate, date),
    eq(transportTrips.direction, direction),
  );

/** Today's run of a route in one direction: who rides it and what has been marked. */
export async function getTrip(
  database: Database,
  ctx: TenantContext,
  routeId: string,
  dir: string,
): Promise<TripView> {
  assertAllowed(ctx, "transport.trips");
  const direction = tripDirection(dir);
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const route = await loadRoute(tx, ctx, routeId, true);
    const now = new Date();
    const date = todayIn(ctx.tenant.timezone, now);
    const termId = await currentTermId(tx, ctx.tenant.id);
    // A child who has left the school drops off the list; the office is shown the assignment to end.
    const assigned = termId
      ? (await readAssignments(tx, ctx.tenant.id, termId, route.id)).filter(
          (a) => ridesOn(a.direction, direction) && !a.leftSchool,
        )
      : [];
    const finisher = alias(users, "finished_by");
    const [trip] = await tx
      .select({ t: transportTrips, finishedBy: finisher.name })
      .from(transportTrips)
      .leftJoin(finisher, eq(finisher.id, transportTrips.finishedByUserId))
      .where(runOf(ctx, route.id, date, direction));
    const by = alias(users, "boarded_by");
    const marks = trip
      ? await tx
          .select({ m: transportTripMarks, by: by.name, s: students, className: classes.name })
          .from(transportTripMarks)
          .innerJoin(by, eq(by.id, transportTripMarks.boardedByUserId))
          .leftJoin(students, eq(students.id, transportTripMarks.studentId))
          .leftJoin(
            enrolments,
            and(
              eq(enrolments.studentId, transportTripMarks.studentId),
              termId ? eq(enrolments.termId, termId) : sql`false`,
            ),
          )
          .leftJoin(classes, eq(classes.id, enrolments.classId))
          .where(and(eq(transportTripMarks.tripId, trip.t.id), isNull(transportTripMarks.cancelledAt)))
          .orderBy(asc(transportTripMarks.boardedAt))
      : [];
    const byStudent = new Map(marks.filter((m) => m.m.studentId).map((m) => [m.m.studentId!, m]));
    const markOf = (m: (typeof marks)[number] | undefined) => ({
      markId: m?.m.id ?? null,
      state: tripState(m?.m),
      boardedAt: m?.m.boardedAt.toISOString() ?? null,
      leftAt: m?.m.leftAt?.toISOString() ?? null,
      markedBy: m?.by ?? null,
    });
    const listed = new Set(assigned.map((a) => a.studentId));
    // One-way hashes only: enough for a phone with no connection to know its own riders' cards (TAP-04).
    const cards = await readCardHashes(tx, ctx.tenant.id, [
      ...listed,
      ...marks.flatMap((m) => (m.m.studentId && !listed.has(m.m.studentId) ? [m.m.studentId] : [])),
    ]);
    const cardsOf = (studentId: string | null) =>
      (studentId ? cards.get(studentId) : undefined) ?? { card: null, blockedCards: [] };
    const riders: TripRider[] = [
      ...assigned.map((a) => ({
        studentId: a.studentId,
        name: a.student,
        className: a.className,
        stop: a.stop,
        time: direction === "to_school" ? a.morningTime : a.afternoonTime,
        extra: false,
        hasPhoto: a.hasPhoto,
        ...cardsOf(a.studentId),
        ...markOf(byStudent.get(a.studentId)),
      })),
      ...marks
        .filter((m) => !m.m.studentId || !listed.has(m.m.studentId))
        .map((m) => ({
          studentId: m.m.studentId,
          name: m.s ? fullName(m.s) : m.m.riderName!,
          className: m.className,
          stop: null,
          time: null,
          extra: true,
          hasPhoto: !!m.s?.photoFileId,
          ...cardsOf(m.m.studentId),
          ...markOf(m),
        })),
    ];
    return {
      routeId: route.id,
      route: route.name,
      vehicle: route.vehicle,
      driver: route.driver,
      date,
      direction,
      riders,
      finishedAt: trip?.t.finishedAt?.toISOString() ?? null,
      finishedBy: trip?.finishedBy ?? null,
      asOf: now.toISOString(),
    };
  });
}

/**
 * Tells the child's families' phones (notifications on) that there is a bus update, if the school wants it. Not for
 * something that happened a while ago (TRN-11): "a bus update" an hour late would only confuse.
 */
export async function notifyFamily(
  tx: Transaction,
  ctx: TenantContext,
  studentId: string | null,
  key: string,
  at: Date,
  now: Date,
) {
  if (ctx.tenant.isDemo || !studentId) return;
  if (now.getTime() - at.getTime() > LATE_MARK_MINUTES * 60_000) return;
  const settings = await readTransportSettings(tx, ctx.tenant.id);
  if (!settings.notifyFamilies) return;
  const phones = (
    await tx
      .select({ phone: guardians.phone })
      .from(studentGuardians)
      .innerJoin(guardians, eq(guardians.id, studentGuardians.guardianId))
      .where(
        and(
          eq(studentGuardians.tenantId, ctx.tenant.id),
          eq(studentGuardians.studentId, studentId),
          isNull(guardians.portalBlockedAt),
        ),
      )
  )
    .map((g) => g.phone)
    .filter((p): p is string => !!p);
  for (const device of await pushSubscriptionsFor(tx, phones))
    await enqueue(tx, {
      channel: "push",
      recipient: device.id,
      template: "transport_push",
      payload: { schoolName: ctx.tenant.name, schoolSlug: ctx.tenant.slug, studentId },
      idempotencyKey: `${key}:${device.id}`,
    });
}

// ——— What staff on the bus do ———

const base = {
  routeId: UUID,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a day."),
  direction: z.enum(TRIP_DIRECTIONS),
};
export const cancelSchema = z
  .object({
    reason: z.enum(MARK_CANCEL_REASONS, { message: "Choose what went wrong." }),
    note: z.preprocess(
      (v) => (typeof v === "string" && v.trim() === "" ? undefined : v),
      z.string().trim().max(200, "Use 200 characters or fewer.").optional(),
    ),
  })
  .refine((c) => c.reason !== "other" || c.note, { message: "Say what went wrong.", path: ["note"] });
/** How it was marked, and for a card the hash of its code. */
const reading = {
  method: z.enum(MARK_METHODS).default("name"),
  card: z.string().regex(CARD_HASH).optional(),
};
const readingFits = (r: { method: MarkMethod; card?: string; studentId?: string }) =>
  r.method === "name" ? !r.card : !!r.card && !!r.studentId;
const actionSchema = z.discriminatedUnion("action", [
  z
    .object({
      ...base,
      action: z.literal("board"),
      markId: UUID,
      studentId: UUID.optional(),
      riderName: z.string().trim().min(1, "Type the child's name.").max(120).optional(),
      ...reading,
    })
    .refine(readingFits, { message: "Read the card again." })
    .refine((b) => !!b.studentId !== !!b.riderName, { message: "Choose a child, or type a name." }),
  z
    .object({ ...base, action: z.literal("leave"), markId: UUID, studentId: UUID.optional(), ...reading })
    .refine(readingFits, { message: "Read the card again." }),
  z.object({
    ...base,
    action: z.literal("cancel"),
    markId: UUID,
    reason: z.enum(MARK_CANCEL_REASONS),
    note: z.string().trim().max(200).optional(),
    stillOnAs: UUID.optional(),
  }),
  z.object({ ...base, action: z.literal("finish") }),
]);

/** Whether anything changed (false: it was already so, e.g. two phones marked the same child). */
export interface TripActionResult {
  changed: boolean;
  markId: string | null;
}

/** When a mark was really made: on the trip's day, not in the future, and not more than two days ago. */
function madeAtFor(ctx: TenantContext, date: string, recordedAt: Date, now: Date): Date {
  if (recordedAt.getTime() > now.getTime() + CLOCK_SLACK_MS)
    throw new DomainError(
      "time_in_future",
      "This phone's clock is ahead of the real time. Set it to automatic, then mark again.",
    );
  if (date < addDays(todayIn(ctx.tenant.timezone, now), -TRIP_DAYS_KEPT))
    throw new DomainError(
      "trip_too_old",
      "This trip was more than two days ago, so it can no longer be changed from the bus. Tell the office.",
    );
  const madeAt = recordedAt > now ? now : recordedAt;
  if (todayIn(ctx.tenant.timezone, madeAt) !== date)
    throw new DomainError("wrong_day", "This was marked on a different day from the trip. Tell the office.");
  return madeAt;
}

/** The trip, held until the end of the transaction so two phones cannot finish and mark it at the same moment. */
export async function lockTrip(tx: Transaction, ctx: TenantContext, tripId: string): Promise<Trip> {
  const [trip] = await tx
    .select()
    .from(transportTrips)
    .where(and(eq(transportTrips.tenantId, ctx.tenant.id), eq(transportTrips.id, tripId)))
    .for("update");
  if (!trip) throw new DomainError("not_found", "Trip not found.");
  return trip;
}

/** One thing done on the bus, with the time it was done (now, when made with a connection). */
export async function applyTripAction(
  database: Database,
  ctx: TenantContext,
  input: unknown,
  recordedAt?: Date,
  now = new Date(),
): Promise<TripActionResult> {
  assertAllowed(ctx, "transport.trips");
  const p = actionSchema.parse(input);
  const at = madeAtFor(ctx, p.date, recordedAt ?? now, now);
  return withTenant(database, scopeOf(ctx), async (tx) => {
    // An archived route still takes what was marked on it before: the children were on the bus.
    const route = await loadRoute(tx, ctx, p.routeId, false);
    if (p.action === "board")
      await tx
        .insert(transportTrips)
        .values({
          tenantId: ctx.tenant.id,
          routeId: route.id,
          onDate: p.date,
          direction: p.direction,
          vehicleId: route.vehicleId,
          startedByUserId: ctx.userId,
          startedAt: at,
        })
        .onConflictDoNothing();
    const [run] = await tx
      .select({ id: transportTrips.id })
      .from(transportTrips)
      .where(runOf(ctx, route.id, p.date, p.direction));
    if (!run)
      throw p.action === "leave"
        ? new DomainError("not_on_board", "Mark the child as on the bus first.")
        : new DomainError("no_marks", "No child has been marked on this trip.");
    const trip = await lockTrip(tx, ctx, run.id);
    if (p.action === "finish") return finishTrip(tx, ctx, trip, at);
    if (p.action === "board") return board(tx, ctx, trip, p, at, now);
    const marks = await tx
      .select()
      .from(transportTripMarks)
      .where(and(eq(transportTripMarks.tenantId, ctx.tenant.id), eq(transportTripMarks.tripId, trip.id)));
    if (p.action === "cancel") {
      const mark = marks.find((m) => m.id === p.markId);
      if (!mark)
        throw new DomainError(
          "not_found",
          "That mark was not kept: someone else had already marked this child.",
        );
      const c = cancelSchema.parse({ reason: p.reason, note: p.note });
      return cancelMark(tx, ctx, trip, mark, { ...c, stillOnAs: p.stillOnAs }, now);
    }
    // Another phone may have marked this child on first, so the child counts as well as the mark's own id.
    const mark =
      marks.find((m) => m.id === p.markId && !m.cancelledAt) ??
      marks.find((m) => !!p.studentId && m.studentId === p.studentId && !m.cancelledAt);
    if (!mark) throw new DomainError("not_on_board", "Mark the child as on the bus first.");
    if (mark.leftAt) return { changed: false, markId: mark.id };
    const cardId = p.card && mark.studentId ? await cardOfStudent(tx, ctx, mark.studentId, p.card) : null;
    await markOff(tx, ctx, mark, at, now, { method: p.method, cardId });
    return { changed: true, markId: mark.id };
  });
}

/** The stop of a child who rides this route this way this term; null for anyone else (an extra rider). */
export async function riderStop(
  tx: Transaction,
  ctx: TenantContext,
  trip: Trip,
  studentId: string,
): Promise<string | null> {
  const termId = await currentTermId(tx, ctx.tenant.id);
  const [a] = termId
    ? await tx
        .select({ stopId: transportAssignments.stopId, direction: transportAssignments.direction })
        .from(transportAssignments)
        .where(
          and(
            eq(transportAssignments.tenantId, ctx.tenant.id),
            eq(transportAssignments.termId, termId),
            eq(transportAssignments.routeId, trip.routeId),
            eq(transportAssignments.studentId, studentId),
            isNull(transportAssignments.endedAt),
          ),
        )
    : [];
  return a && ridesOn(a.direction, trip.direction) ? a.stopId : null;
}

async function board(
  tx: Transaction,
  ctx: TenantContext,
  trip: Trip,
  p: { markId: string; studentId?: string; riderName?: string; method: MarkMethod; card?: string },
  at: Date,
  now: Date,
): Promise<TripActionResult> {
  let stopId: string | null = null;
  let cardId: string | null = null;
  if (p.studentId) {
    const [student] = await tx
      .select({ status: students.status })
      .from(students)
      .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, p.studentId)));
    if (!student) throw new DomainError("not_found", "Student not found.");
    const [open] = await tx
      .select({ id: transportTripMarks.id })
      .from(transportTripMarks)
      .where(
        and(
          eq(transportTripMarks.tripId, trip.id),
          eq(transportTripMarks.studentId, p.studentId),
          isNull(transportTripMarks.cancelledAt),
        ),
      );
    if (open) return { changed: false, markId: open.id };
    // A child who has left may still be on a phone's saved list. They were on the bus, so it is kept, as an extra
    // rider for the office to look at (SID-04).
    if (ENROLLED_STATUSES.includes(student.status)) stopId = await riderStop(tx, ctx, trip, p.studentId);
    if (p.card) cardId = await cardOfStudent(tx, ctx, p.studentId, p.card);
  }
  try {
    await tx.transaction((sp) =>
      sp.insert(transportTripMarks).values({
        id: p.markId,
        tenantId: ctx.tenant.id,
        tripId: trip.id,
        studentId: p.studentId ?? null,
        riderName: p.riderName ?? null,
        extra: !stopId,
        stopId,
        boardedAt: at,
        boardedByUserId: ctx.userId,
        boardedMethod: p.method,
        boardedCardId: cardId,
        receivedAt: now,
      }),
    );
  } catch (error) {
    if (pgErrorCode(error) === PG_UNIQUE_VIOLATION)
      throw new DomainError("already_marked", "This mark was already made. Mark the child again.");
    throw error;
  }
  // A child got on after the bus was checked, so it has to be checked again.
  if (trip.finishedAt && at > trip.finishedAt) await reopenTrip(tx, ctx, trip);
  await notifyFamily(tx, ctx, p.studentId ?? null, `mark:${p.markId}:boarded`, at, now);
  return { changed: true, markId: p.markId };
}

/** Marks a child off the bus, at school in the morning or at their stop in the afternoon. */
export async function markOff(
  tx: Transaction,
  ctx: TenantContext,
  mark: Mark,
  at: Date,
  now: Date,
  by: { method: MarkMethod; cardId: string | null } = { method: "name", cardId: null },
) {
  // Two phones' clocks can differ by a little; more than that is a real mistake.
  if (at.getTime() < mark.boardedAt.getTime() - CLOCK_SLACK_MS)
    throw new DomainError("before_boarding", "This is before the child got on the bus.");
  await tx
    .update(transportTripMarks)
    .set({
      leftAt: at < mark.boardedAt ? mark.boardedAt : at,
      leftByUserId: ctx.userId,
      leftReceivedAt: now,
      leftMethod: by.method,
      leftCardId: by.cardId,
    })
    .where(eq(transportTripMarks.id, mark.id));
  await notifyFamily(tx, ctx, mark.studentId, `mark:${mark.id}:left`, at, now);
}

/**
 * Cancels a mark made by mistake, once; it is kept. When only "got off" was wrong, a new mark carries on from it
 * with the time the child got on, and the bus is no longer empty, so a finished trip opens again.
 */
export async function cancelMark(
  tx: Transaction,
  ctx: TenantContext,
  trip: Trip,
  mark: Mark,
  input: { reason: (typeof MARK_CANCEL_REASONS)[number]; note?: string; stillOnAs?: string },
  now: Date,
): Promise<TripActionResult> {
  if (mark.cancelledAt) return { changed: false, markId: mark.id };
  if (input.stillOnAs && !mark.leftAt)
    throw new DomainError("not_off", "This child is not marked as off the bus.");
  await tx
    .update(transportTripMarks)
    .set({
      cancelledAt: now,
      cancelledByUserId: ctx.userId,
      cancelReason: input.reason,
      cancelNote: input.note ?? null,
    })
    .where(eq(transportTripMarks.id, mark.id));
  if (input.stillOnAs) {
    await tx.insert(transportTripMarks).values({
      id: input.stillOnAs,
      tenantId: mark.tenantId,
      tripId: mark.tripId,
      studentId: mark.studentId,
      riderName: mark.riderName,
      matchedAt: mark.matchedAt,
      matchedByUserId: mark.matchedByUserId,
      extra: mark.extra,
      stopId: mark.stopId,
      boardedAt: mark.boardedAt,
      boardedByUserId: mark.boardedByUserId,
      receivedAt: mark.receivedAt,
      boardedMethod: mark.boardedMethod,
      boardedCardId: mark.boardedCardId,
      carriedFromId: mark.id,
    });
    if (trip.finishedAt) await reopenTrip(tx, ctx, trip);
  }
  await recordAudit(tx, {
    tenantId: ctx.tenant.id,
    actorUserId: ctx.userId,
    action: "transport.mark_cancelled",
    entityType: "transport_trip",
    entityId: trip.id,
    metadata: { studentId: mark.studentId, reason: input.reason, stillOnBus: !!input.stillOnAs },
  });
  // The parent view was wrong until now, so a family told today is told there is something new.
  if (trip.onDate === todayIn(ctx.tenant.timezone, now))
    await notifyFamily(tx, ctx, mark.studentId, `mark:${mark.id}:cancelled`, now, now);
  return { changed: true, markId: input.stillOnAs ?? null };
}

/** Finishes a trip: staff walked through the bus and it is empty. Refused while a child is marked on it. */
export async function finishTrip(
  tx: Transaction,
  ctx: TenantContext,
  trip: Trip,
  at: Date,
): Promise<TripActionResult> {
  if (trip.finishedAt) return { changed: false, markId: null };
  const marks = await tx
    .select({ m: transportTripMarks, s: students })
    .from(transportTripMarks)
    .leftJoin(students, eq(students.id, transportTripMarks.studentId))
    .where(and(eq(transportTripMarks.tripId, trip.id), isNull(transportTripMarks.cancelledAt)))
    .orderBy(asc(transportTripMarks.boardedAt));
  const aboard = marks.filter((x) => !x.m.leftAt).map((x) => (x.s ? fullName(x.s) : x.m.riderName!));
  if (aboard.length)
    throw new DomainError("children_on_board", `Still marked on the bus: ${aboard.join(", ")}.`);
  if (marks.some((x) => x.m.boardedAt > at || x.m.leftAt! > at))
    throw new DomainError(
      "marked_since",
      "Children were marked on this trip after it was finished. Check the bus and finish it again.",
    );
  await tx
    .update(transportTrips)
    .set({ finishedAt: at, finishedByUserId: ctx.userId })
    .where(eq(transportTrips.id, trip.id));
  await recordAudit(tx, {
    tenantId: ctx.tenant.id,
    actorUserId: ctx.userId,
    action: "transport.trip_finished",
    entityType: "transport_trip",
    entityId: trip.id,
    metadata: { finishedAt: at.toISOString() },
  });
  return { changed: true, markId: null };
}

async function reopenTrip(tx: Transaction, ctx: TenantContext, trip: Trip) {
  await tx
    .update(transportTrips)
    .set({ finishedAt: null, finishedByUserId: null, alertedAt: null })
    .where(eq(transportTrips.id, trip.id));
  await recordAudit(tx, {
    tenantId: ctx.tenant.id,
    actorUserId: ctx.userId,
    action: "transport.trip_reopened",
    entityType: "transport_trip",
    entityId: trip.id,
    metadata: { wasFinishedAt: trip.finishedAt!.toISOString() },
  });
}

// ——— Finding a child who is not on the list, and photos ———

/** Children at the school by name, for an extra rider (TRN-09): a name and class only. */
export async function searchRiders(
  database: Database,
  ctx: TenantContext,
  query: unknown,
): Promise<{ id: string; name: string; className: string | null }[]> {
  assertAllowed(ctx, "transport.trips");
  const words = z.string().max(80).catch("").parse(query).trim().split(/\s+/).filter(Boolean).slice(0, 4);
  if (words.join("").length < 2) return [];
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const termId = await currentTermId(tx, ctx.tenant.id);
    if (!termId) return [];
    const rows = await tx
      .select({ s: students, className: classes.name })
      .from(students)
      .leftJoin(enrolments, and(eq(enrolments.studentId, students.id), eq(enrolments.termId, termId)))
      .leftJoin(classes, eq(classes.id, enrolments.classId))
      .where(
        and(
          eq(students.tenantId, ctx.tenant.id),
          inArray(students.status, [...ENROLLED_STATUSES]),
          // Staff of one campus find that campus's children; for any other child they type the name.
          ctx.campusIds === null
            ? undefined
            : ctx.campusIds.length
              ? inArray(classes.campusId, ctx.campusIds)
              : sql`false`,
          ...words.map((w) => {
            const like = `%${w.replace(/[\\%_]/g, "\\$&")}%`;
            return or(
              ilike(students.firstName, like),
              ilike(students.otherNames, like),
              ilike(students.lastName, like),
            );
          }),
        ),
      )
      .orderBy(asc(students.firstName), asc(students.lastName))
      .limit(10);
    return rows.map((r) => ({ id: r.s.id, name: fullName(r.s), className: r.className }));
  });
}

/**
 * Whose card this is, for one read on the bus that is not on the phone's list (TAP-03): a name and class only, by the
 * hash of its code. Null for a card the school never issued; asking about many of those is refused for a while.
 */
export async function lookUpCard(
  database: Database,
  ctx: TenantContext,
  hash: unknown,
): Promise<FoundCard | null> {
  assertAllowed(ctx, "transport.trips");
  const parsed = z.string().regex(CARD_HASH).safeParse(hash);
  if (!parsed.success) return null;
  return withTenant(database, scopeOf(ctx), (tx) => findCard(tx, ctx, parsed.data));
}

/**
 * The photo of a child on this route, for staff on the bus (TRN-10): one who rides it this term, or was marked on
 * it in the last days. Anyone else's is not found, whoever asks.
 */
export async function getRiderPhoto(
  database: Database,
  ctx: TenantContext,
  routeId: string,
  studentId: string,
) {
  assertAllowed(ctx, "transport.trips");
  if (!UUID.safeParse(routeId).success || !UUID.safeParse(studentId).success) return null;
  return withTenant(database, scopeOf(ctx), async (tx) => {
    const termId = await currentTermId(tx, ctx.tenant.id);
    const [rides] = termId
      ? await tx
          .select({ id: transportAssignments.id })
          .from(transportAssignments)
          .where(
            and(
              eq(transportAssignments.tenantId, ctx.tenant.id),
              eq(transportAssignments.termId, termId),
              eq(transportAssignments.routeId, routeId),
              eq(transportAssignments.studentId, studentId),
              isNull(transportAssignments.endedAt),
            ),
          )
      : [];
    const [marked] = rides
      ? [rides]
      : await tx
          .select({ id: transportTripMarks.id })
          .from(transportTripMarks)
          .innerJoin(transportTrips, eq(transportTrips.id, transportTripMarks.tripId))
          .where(
            and(
              eq(transportTripMarks.tenantId, ctx.tenant.id),
              eq(transportTripMarks.studentId, studentId),
              isNull(transportTripMarks.cancelledAt),
              eq(transportTrips.routeId, routeId),
              gte(transportTrips.onDate, addDays(todayIn(ctx.tenant.timezone), -TRIP_DAYS_KEPT)),
            ),
          )
          .limit(1);
    if (!marked) return null;
    const [row] = await tx
      .select({ photo: students.photoFileId })
      .from(students)
      .where(and(eq(students.tenantId, ctx.tenant.id), eq(students.id, studentId)));
    return row?.photo ? readStoredFile(tx, ctx.tenant.id, row.photo, "student_photo") : null;
  });
}

// ——— The parent view (TRN-03b) ———

export interface ParentTransport {
  route: string;
  /** Null for a child who is on no route, but was on a bus today. */
  stop: string | null;
  morningTime: string | null;
  afternoonTime: string | null;
  ride: RideDirection | null;
  /** Today's runs with any mark, morning first. */
  today: {
    id: string;
    direction: TripDirection;
    boardedAt: Date;
    /** The child's own card was read, rather than staff marking them by name (TAP-06). */
    boardedByCard: boolean;
    leftAt: Date | null;
    leftByCard: boolean;
  }[];
}

/** A child's route and today's trips, for the parent view (no user: the tenant transaction is the parent's). */
export async function readParentTransport(
  tx: Transaction,
  tenantId: string,
  studentId: string,
  today: string,
): Promise<ParentTransport | null> {
  const termId = await currentTermId(tx, tenantId);
  if (!termId) return null;
  const [a] = await tx
    .select({
      route: transportRoutes.name,
      stop: transportStops.name,
      morningTime: transportStops.morningTime,
      afternoonTime: transportStops.afternoonTime,
      ride: transportAssignments.direction,
    })
    .from(transportAssignments)
    .innerJoin(transportRoutes, eq(transportRoutes.id, transportAssignments.routeId))
    .innerJoin(transportStops, eq(transportStops.id, transportAssignments.stopId))
    .where(
      and(
        eq(transportAssignments.tenantId, tenantId),
        eq(transportAssignments.termId, termId),
        eq(transportAssignments.studentId, studentId),
        isNull(transportAssignments.endedAt),
      ),
    );
  const marks = await tx
    .select({
      id: transportTripMarks.id,
      route: transportRoutes.name,
      direction: transportTrips.direction,
      boardedAt: transportTripMarks.boardedAt,
      leftAt: transportTripMarks.leftAt,
      boardedCardId: transportTripMarks.boardedCardId,
      leftCardId: transportTripMarks.leftCardId,
    })
    .from(transportTripMarks)
    .innerJoin(transportTrips, eq(transportTrips.id, transportTripMarks.tripId))
    .innerJoin(transportRoutes, eq(transportRoutes.id, transportTrips.routeId))
    .where(
      and(
        eq(transportTripMarks.tenantId, tenantId),
        eq(transportTripMarks.studentId, studentId),
        eq(transportTrips.onDate, today),
        isNull(transportTripMarks.cancelledAt),
      ),
    )
    .orderBy(desc(sql`${transportTrips.direction} = 'to_school'`), asc(transportTripMarks.boardedAt));
  const trips = marks.map((m) => ({
    id: m.id,
    direction: m.direction,
    boardedAt: m.boardedAt,
    boardedByCard: m.boardedCardId !== null,
    leftAt: m.leftAt,
    leftByCard: m.leftCardId !== null,
  }));
  if (a) return { ...a, today: trips };
  return marks.length
    ? { route: marks[0]!.route, stop: null, morningTime: null, afternoonTime: null, ride: null, today: trips }
    : null;
}

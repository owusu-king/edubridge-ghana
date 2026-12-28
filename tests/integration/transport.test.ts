import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDays } from "@/lib/attendance";
import { todayIn } from "@/lib/format";
import type { TripAction, TripDirection } from "@/lib/transport";
import { ForbiddenError } from "@/server/authz/permissions";
import { getOperationsNow } from "@/server/dashboard/board-summary";
import { withTenant } from "@/server/db/context";
import {
  auditEvents,
  notificationOutbox,
  sessions,
  transportAssignments,
  transportTripMarks,
  transportTrips,
} from "@/server/db/schema";
import { exportDataset } from "@/server/export/datasets";
import { billTerm, getBillingStatus, getStudentAccount } from "@/server/fees/ledger";
import {
  createFeeItem,
  listStudentFeeOptions,
  setFeeItemDetails,
  setStudentFeeOption,
} from "@/server/fees/structure";
import { getParentChild } from "@/server/parents/portal";
import { savePushSubscription } from "@/server/parents/push";
import { createParentSession, validateParentSession } from "@/server/parents/sessions";
import { saveStaffPushSubscription } from "@/server/notifications/staff-push";
import { addGuardian } from "@/server/students/guardians";
import { setStudentPhoto } from "@/server/students/profile";
import { setStudentStatus } from "@/server/students/service";
import { applyOperations } from "@/server/sync/protocol";
import { SYNC_HANDLERS } from "@/server/sync/handlers";
import { assignStudent, endAssignment, listAssignments } from "@/server/transport/assignments";
import {
  getRoute,
  listRoutes,
  saveRoute,
  saveStop,
  saveVehicle,
  setFares,
  setFinishTimes,
  setNotifyFamilies,
  setRouteArchived,
  setTransportFeeItem,
} from "@/server/transport/setup";
import {
  cancelTripMark,
  confirmTripFinished,
  countTripsNotConfirmed,
  getTripRecord,
  listTrips,
  matchRider,
  recordLeft,
  runTripAlerts,
} from "@/server/transport/trip-office";
import { applyTripAction, getRiderPhoto, getTrip, searchRiders } from "@/server/transport/trips";
import { conn, school, type School } from "../support/mobile-money";

// Push needs a public key configured (web push, PSH-03).
beforeAll(() => {
  process.env.VAPID_PUBLIC_KEY = "BA" + randomBytes(60).toString("base64url");
});
afterAll(async () => {
  delete process.env.VAPID_PUBLIC_KEY;
  await conn.close();
});

/** A school with a bus, a route with two stops, a Transport fee item and fares, and three Basic 4 students. */
async function setup() {
  const s = await school();
  const kwame = (await s.add("Kwame", s.classA)).id;
  const esi = (await s.add("Esi", s.classA)).id;
  const ama = (await s.add("Ama", s.classA)).id;
  const bus = await saveVehicle(conn.app, s.owner, {
    name: "Bus 1",
    registration: "GT 1234-24",
    seats: "33",
    driverName: "Kwesi Appiah",
    driverPhone: "024 555 0177",
  });
  const route = await saveRoute(conn.app, s.owner, { name: "Tema Community 25", vehicleId: bus });
  const junction = await saveStop(conn.app, s.owner, route, {
    name: "Community 25 junction",
    morningTime: "06:40",
    afternoonTime: "15:50",
  });
  const barrier = await saveStop(conn.app, s.owner, route, { name: "Kpone barrier", morningTime: "06:55" });
  const item = await createFeeItem(conn.app, s.owner, { name: "Transport" });
  await setFeeItemDetails(conn.app, s.owner, item, { category: "transport", optional: true });
  return { s, kwame, esi, ama, bus, route, junction, barrier, item };
}

/** Rows a raw statement changes, as the application role (no service checks). */
const raw = (s: School, statement: ReturnType<typeof sql>) =>
  withTenant(conn.app, { tenantId: s.tenant.id, userId: s.owner.userId }, (tx) => tx.execute(statement));

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
const TODAY = todayIn("Africa/Accra");
const YESTERDAY = addDays(TODAY, -1);
/** A time on a day (Ghana keeps UTC). */
const at = (time: string, day = YESTERDAY) => new Date(`${day}T${time}:00Z`);

/** The teacher on the bus: each thing done, at a time (now, unless given), reaching the server at `received`. */
function onBus(s: School, routeId: string, direction: TripDirection = "to_school", date = TODAY) {
  const act = (action: TripAction, made?: Date, received = made) =>
    applyTripAction(conn.app, s.teacher, { ...action, routeId, date, direction }, made, received);
  return {
    act,
    board: (markId: string, studentId: string, made?: Date, received?: Date) =>
      act({ action: "board", markId, studentId }, made, received),
    leave: (markId: string, studentId?: string, made?: Date, received?: Date) =>
      act({ action: "leave", markId, ...(studentId ? { studentId } : {}) }, made, received),
    finish: (made?: Date, received?: Date) => act({ action: "finish" }, made, received),
  };
}

const pushSubscription = () => ({
  endpoint: `https://push.example.test/send/${randomBytes(12).toString("hex")}`,
  keys: {
    p256dh: "B" + randomBytes(64).toString("base64url"),
    auth: randomBytes(16).toString("base64url"),
  },
});

/** Gives a child a guardian whose phone has notifications on. */
async function familyPhone(s: School, studentId: string) {
  const phone = `+23324${randomInt(1000000, 9999999)}`;
  await addGuardian(conn.app, s.owner, studentId, {
    fullName: "Grace Mensah",
    phone,
    relationship: "mother",
    isPrimary: true,
  });
  const { token } = await createParentSession(conn.app, phone);
  await savePushSubscription(conn.app, (await validateParentSession(conn.app, token))!, pushSubscription());
  return phone;
}

const familyPushes = async (studentId: string) =>
  (
    await conn.owner
      .select({ id: notificationOutbox.id })
      .from(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.template, "transport_push"),
          sql`${notificationOutbox.payload}->>'studentId' = ${studentId}`,
        ),
      )
  ).length;

/** The trip events in the audit trail, by name. */
const tripAudit = async (s: School) =>
  (
    await withTenant(conn.app, { tenantId: s.tenant.id, userId: s.owner.userId }, (tx) =>
      tx
        .select({ action: auditEvents.action })
        .from(auditEvents)
        .where(eq(auditEvents.entityType, "transport_trip")),
    )
  )
    .map((e) => e.action)
    .sort();

const transportLines = async (s: School, studentId: string) =>
  (await getStudentAccount(conn.app, s.bursar, studentId))!.entries
    .filter((e) => e.description.startsWith("Transport"))
    .map((e) => e.amountPesewas);

describe("transport routes and fares (TRN-01, TRN-02)", () => {
  it("sets up a route, puts students on stops, and bills each one their fare through the ledger", async () => {
    const { s, kwame, esi, ama, route, junction, barrier, item } = await setup();
    const detail = (await getRoute(conn.app, s.owner, route))!;
    expect(detail).toMatchObject({ vehicle: "Bus 1", stops: 2 });
    expect(detail.stopList.map((x) => [x.sequence, x.name, x.morningTime])).toEqual([
      [1, "Community 25 junction", "06:40"],
      [2, "Kpone barrier", "06:55"],
    ]);
    await expect(saveStop(conn.app, s.owner, route, { name: "Late", morningTime: "6.40" })).rejects.toThrow();
    await expect(saveRoute(conn.app, s.owner, { name: "tema community 25" })).rejects.toThrow(
      "already a route with this name",
    );

    // Fares and the fee item are fees: the Accountant sets them, the Head teacher cannot.
    await expect(setFares(conn.app, s.head, route, { fare: "450" })).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setTransportFeeItem(conn.app, s.head, item)).rejects.toBeInstanceOf(ForbiddenError);
    await setTransportFeeItem(conn.app, s.bursar, item);
    await setFares(conn.app, s.bursar, route, { fare: "450", [`stop:${barrier}`]: "300" });
    await expect(setFares(conn.app, s.bursar, route, { fare: "lots" })).rejects.toThrow("Enter an amount");

    // The office puts students on stops; teachers cannot.
    await expect(
      assignStudent(conn.app, s.teacher, { studentId: kwame, stopId: junction, direction: "both" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await assignStudent(conn.app, s.head, { studentId: kwame, stopId: junction, direction: "both" });
    await assignStudent(conn.app, s.head, { studentId: esi, stopId: barrier, direction: "to_school" });
    const { assignments } = await listAssignments(conn.app, s.bursar);
    expect(assignments.map((a) => [a.student, a.stop, a.direction, a.farePesewas])).toEqual([
      ["Kwame Mensah", "Community 25 junction", "both", 45000],
      ["Esi Mensah", "Kpone barrier", "to_school", 30000],
    ]);
    expect((await listRoutes(conn.app, s.owner))[0]!.riders).toBe(2);

    // While Transport decides who pays it, the item is not chosen on the student's fee page.
    expect((await listStudentFeeOptions(conn.app, s.bursar, ama)).map((o) => o.name)).not.toContain(
      "Transport",
    );
    await expect(
      setStudentFeeOption(conn.app, s.bursar, ama, { feeItemId: item, takes: true }),
    ).rejects.toThrow("charged from the student's route");

    // Billing the term charges each rider their fare, and nobody else.
    await billTerm(conn.app, s.bursar, s.termId);
    expect(await transportLines(s, kwame)).toEqual([45000]);
    expect(await transportLines(s, esi)).toEqual([30000]);
    expect(await transportLines(s, ama)).toEqual([]);

    // A move after billing never changes a charge: it shows as a difference for the Accountant.
    await assignStudent(conn.app, s.head, { studentId: kwame, stopId: barrier, direction: "both" });
    const status = (await getBillingStatus(conn.app, s.bursar, s.termId))!;
    expect(status.differences).toEqual([
      expect.objectContaining({
        studentName: "Kwame Mensah",
        itemName: "Transport",
        billedPesewas: 45000,
        structurePesewas: 30000,
      }),
    ]);
    expect(await transportLines(s, kwame)).toEqual([45000]);
    // The old assignment is kept as ended.
    const history = await withTenant(conn.app, { tenantId: s.tenant.id, userId: s.owner.userId }, (tx) =>
      tx
        .select({ stopId: transportAssignments.stopId, endedAt: transportAssignments.endedAt })
        .from(transportAssignments)
        .where(
          and(eq(transportAssignments.tenantId, s.tenant.id), eq(transportAssignments.studentId, kwame)),
        ),
    );
    expect(history.map((h) => [h.stopId, h.endedAt !== null]).sort()).toEqual(
      [
        [junction, true],
        [barrier, false],
      ].sort(),
    );

    // A route with riders cannot be archived; history cannot be rewritten in the database.
    await expect(setRouteArchived(conn.app, s.owner, route, true)).rejects.toThrow("Move them first.");
    await expect(
      raw(s, sql`update transport_assignments set stop_id = ${junction} where student_id = ${kwame}`),
    ).rejects.toThrow();
    await expect(
      raw(s, sql`delete from transport_assignments where student_id = ${kwame}`),
    ).rejects.toThrow();
    await expect(raw(s, sql`delete from transport_routes where id = ${route}`)).rejects.toThrow();

    const file = await exportDataset(conn.app, s.owner, "transport");
    expect(file.rows).toBe(3);
    // Another school sees none of it.
    const other = await school();
    expect(await listRoutes(conn.app, other.owner)).toEqual([]);
    const { assignments: left } = await listAssignments(conn.app, s.owner);
    await endAssignment(conn.app, s.owner, left.find((a) => a.studentId === esi)!.id);
    await expect(endAssignment(conn.app, s.owner, left.find((a) => a.studentId === esi)!.id)).rejects.toThrow(
      "no longer on that route",
    );
  });
});

describe("trips (TRN-03)", () => {
  it("marks children on and off once, tells families by push, and shows it in the parent view", async () => {
    const { s, kwame, esi, route, junction, barrier } = await setup();
    await assignStudent(conn.app, s.owner, { studentId: kwame, stopId: junction, direction: "both" });
    await assignStudent(conn.app, s.owner, { studentId: esi, stopId: barrier, direction: "to_school" });
    const phone = `+23324${randomInt(1000000, 9999999)}`;
    await addGuardian(conn.app, s.owner, kwame, {
      fullName: "Grace Mensah",
      phone,
      relationship: "mother",
      isPrimary: true,
    });
    const { token } = await createParentSession(conn.app, phone);
    await savePushSubscription(conn.app, (await validateParentSession(conn.app, token))!, {
      endpoint: `https://push.example.test/send/${randomBytes(12).toString("hex")}`,
      keys: {
        p256dh: "B" + randomBytes(64).toString("base64url"),
        auth: randomBytes(16).toString("base64url"),
      },
    });

    // The teacher on the bus sees who rides each way.
    const morning = await getTrip(conn.app, s.teacher, route, "to_school");
    expect(morning.riders.map((r) => [r.name, r.stop, r.time, r.state])).toEqual([
      ["Kwame Mensah", "Community 25 junction", "06:40", "waiting"],
      ["Esi Mensah", "Kpone barrier", "06:55", "waiting"],
    ]);
    expect((await getTrip(conn.app, s.teacher, route, "from_school")).riders.map((r) => r.name)).toEqual([
      "Kwame Mensah",
    ]);
    await expect(getTrip(conn.app, s.bursar, route, "to_school")).rejects.toBeInstanceOf(ForbiddenError);

    const bus = onBus(s, route);
    await expect(bus.leave(randomUUID(), kwame)).rejects.toThrow("on the bus first");
    const first = randomUUID();
    expect(await bus.board(first, kwame)).toEqual({ changed: true, markId: first });
    // Two phones marking the same child is no error: the first mark counts.
    expect(await bus.board(randomUUID(), kwame)).toEqual({ changed: false, markId: first });
    expect(await bus.leave(first, kwame)).toEqual({ changed: true, markId: first });
    expect(await bus.leave(first, kwame)).toEqual({ changed: false, markId: first });
    expect((await getTrip(conn.app, s.teacher, route, "to_school")).riders[0]).toMatchObject({
      state: "off",
    });

    // One push for getting on and one for getting off; nothing private in it.
    const pushes = await conn.owner
      .select({ payload: notificationOutbox.payload })
      .from(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.template, "transport_push"),
          sql`${notificationOutbox.payload}->>'studentId' = ${kwame}`,
        ),
      );
    expect(pushes).toHaveLength(2);

    // The parent view shows the route, stop and today's times.
    const child = (await getParentChild(conn.app, phone, s.tenant.slug, kwame))!;
    expect(child.transport).toMatchObject({
      route: "Tema Community 25",
      stop: "Community 25 junction",
      ride: "both",
    });
    expect(child.transport!.today).toEqual([
      expect.objectContaining({ direction: "to_school", leftAt: expect.any(Date) }),
    ]);

    // With notifications off, the afternoon run tells nobody.
    await setNotifyFamilies(conn.app, s.owner, false);
    await onBus(s, route, "from_school").board(randomUUID(), kwame);
    const after = await conn.owner
      .select({ id: notificationOutbox.id })
      .from(notificationOutbox)
      .where(
        and(
          eq(notificationOutbox.template, "transport_push"),
          sql`${notificationOutbox.payload}->>'studentId' = ${kwame}`,
        ),
      );
    expect(after).toHaveLength(2);

    // Marks are kept as made.
    await expect(
      raw(s, sql`update transport_trip_marks set boarded_at = now() where student_id = ${kwame}`),
    ).rejects.toThrow();
    await expect(raw(s, sql`delete from transport_trip_marks where student_id = ${kwame}`)).rejects.toThrow();
    const file = await exportDataset(conn.app, s.owner, "transport_trips");
    expect(file.rows).toBe(2);
  });
});

describe("trips without a connection, and putting mistakes right (TRN-05 to TRN-11)", () => {
  /** Kwame rides both ways and Esi to school. */
  async function busy() {
    const x = await setup();
    await assignStudent(conn.app, x.s.owner, { studentId: x.kwame, stopId: x.junction, direction: "both" });
    await assignStudent(conn.app, x.s.owner, { studentId: x.esi, stopId: x.barrier, direction: "to_school" });
    return x;
  }

  it("takes marks kept on a phone once, with the time they were made, and refuses impossible times", async () => {
    const { s, kwame, esi, route } = await busy();
    const phone = await familyPhone(s, kwame);
    const ops = (["board", "leave"] as const).map((action, i) => ({
      id: randomUUID(),
      kind: "transport.trip" as const,
      recordedAt: at(i ? "07:10" : "06:42").toISOString(),
      payload: {
        action,
        routeId: route,
        date: YESTERDAY,
        direction: "to_school",
        markId: "",
        studentId: kwame,
      },
    }));
    const markId = randomUUID();
    for (const op of ops) op.payload.markId = markId;
    const send = () => applyOperations(conn.app, s.teacher, { operations: ops }, SYNC_HANDLERS);
    expect((await send()).map((o) => o.status)).toEqual(["applied", "applied"]);
    expect((await send()).map((o) => o.status)).toEqual(["applied", "applied"]);
    const [trip] = await listTrips(conn.app, s.owner);
    expect(trip).toMatchObject({ onDate: YESTERDAY, boarded: 1, off: 1, finishedAt: null });
    const record = (await getTripRecord(conn.app, s.owner, trip!.id))!;
    expect(record.marks).toHaveLength(1);
    expect(record.marks[0]).toMatchObject({ id: markId, boardedAt: at("06:42"), leftAt: at("07:10") });
    expect(record.marks[0]!.receivedAt.getTime()).toBeGreaterThan(at("23:59").getTime());
    // A day late: nobody's phone is disturbed, and yesterday is not shown as today.
    expect(await familyPushes(kwame)).toBe(0);
    expect((await getParentChild(conn.app, phone, s.tenant.slug, kwame))!.transport!.today).toEqual([]);

    const yesterday = onBus(s, route, "to_school", YESTERDAY);
    // Half an hour is the limit for telling families.
    const afternoon = onBus(s, route, "from_school", YESTERDAY);
    const late = randomUUID();
    await afternoon.board(late, kwame, at("15:00"), at("15:31"));
    expect(await familyPushes(kwame)).toBe(0);
    await afternoon.leave(late, kwame, at("15:20"), at("15:50"));
    expect(await familyPushes(kwame)).toBe(1);

    await expect(yesterday.board(randomUUID(), esi, at("08:06"), at("08:00"))).rejects.toThrow(
      "clock is ahead",
    );
    await expect(
      yesterday.board(randomUUID(), esi, at("06:40"), at("06:40", addDays(YESTERDAY, 3))),
    ).rejects.toThrow("more than two days ago");
    await expect(yesterday.board(randomUUID(), esi, at("06:40", TODAY), at("06:40", TODAY))).rejects.toThrow(
      "a different day",
    );
    const mark = randomUUID();
    await yesterday.board(mark, esi, at("06:50"));
    await expect(yesterday.leave(mark, esi, at("06:30"), at("07:00"))).rejects.toThrow(
      "before the child got on",
    );
    // Another school's route is not found, and the Accountant cannot mark.
    const other = await school();
    await expect(onBus(other, route).board(randomUUID(), kwame)).rejects.toThrow("Route not found");
    await expect(
      applyTripAction(conn.app, s.bursar, {
        action: "finish",
        routeId: route,
        date: TODAY,
        direction: "to_school",
      }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("cancels a mark once, keeps it, and carries on when only getting off was wrong", async () => {
    const { s, kwame, esi, route } = await busy();
    const bus = onBus(s, route, "to_school", YESTERDAY);
    const [a, b, c] = [randomUUID(), randomUUID(), randomUUID()];
    await bus.board(a, kwame, at("06:42"));
    await bus.leave(a, kwame, at("06:44"));
    await expect(bus.act({ action: "cancel", markId: a, reason: "other" }, at("06:45"))).rejects.toThrow(
      "Say what went wrong",
    );
    await bus.act({ action: "cancel", markId: a, reason: "mistake", stillOnAs: b }, at("06:45"));
    // Sent again by the phone: no change.
    expect(
      await bus.act({ action: "cancel", markId: a, reason: "mistake", stillOnAs: c }, at("06:46")),
    ).toMatchObject({ changed: false });
    const [trip] = await listTrips(conn.app, s.owner);
    let record = (await getTripRecord(conn.app, s.owner, trip!.id))!;
    expect(record.marks.find((m) => m.id === b)).toMatchObject({ boardedAt: at("06:42"), leftAt: null });
    expect(record.marks.find((m) => m.id === a)).toMatchObject({
      leftAt: at("06:44"),
      cancelReason: "mistake",
      cancelledBy: "Teacher",
    });
    // The wrong child: cancelled by the office later, then marked again.
    const wrong = randomUUID();
    await bus.board(wrong, esi, at("06:50"));
    await expect(
      cancelTripMark(conn.app, s.teacher, wrong, { reason: "wrong_child" }),
    ).rejects.toBeInstanceOf(ForbiddenError);
    await cancelTripMark(conn.app, s.head, wrong, { reason: "wrong_child", note: "" });
    await expect(cancelTripMark(conn.app, s.head, wrong, { reason: "mistake" })).rejects.toThrow(
      "already been cancelled",
    );
    expect(await bus.board(randomUUID(), esi, at("06:55"))).toMatchObject({ changed: true });
    record = (await getTripRecord(conn.app, s.owner, trip!.id))!;
    expect(record.marks.filter((m) => m.cancelledAt)).toHaveLength(2);
    expect((await tripAudit(s)).filter((x) => x === "transport.mark_cancelled")).toHaveLength(2);
    // Kept as made, in the database too: neither changed back nor deleted.
    for (const statement of [
      sql`update transport_trip_marks set cancelled_at = null, cancelled_by_user_id = null, cancel_reason = null where id = ${wrong}`,
      sql`update transport_trip_marks set cancel_note = 'x' where id = ${wrong}`,
      sql`update transport_trip_marks set left_at = now() where id = ${a}`,
      sql`delete from transport_trip_marks where id = ${wrong}`,
    ])
      await expect(raw(s, statement)).rejects.toThrow();
  });

  it("finishes a trip only when nobody is on the bus, and opens it again when a child gets on after", async () => {
    const { s, kwame, esi, route } = await busy();
    const bus = onBus(s, route, "to_school", YESTERDAY);
    await expect(bus.finish(at("06:30"))).rejects.toThrow("No child has been marked");
    const [a, b] = [randomUUID(), randomUUID()];
    await bus.board(a, kwame, at("06:42"));
    await bus.board(b, esi, at("06:55"));
    await bus.leave(a, kwame, at("07:10"));
    await expect(bus.finish(at("07:11"))).rejects.toThrow("Still marked on the bus: Esi Mensah.");
    await bus.leave(b, esi, at("07:11"));
    await bus.finish(at("07:12"));
    expect(await bus.finish(at("07:13"))).toMatchObject({ changed: false });
    const [trip] = await listTrips(conn.app, s.owner);
    expect(trip).toMatchObject({ finishedAt: at("07:12"), notConfirmed: false });
    expect((await getTripRecord(conn.app, s.owner, trip!.id))!.finishedBy).toBe("Teacher");
    // Only getting off was wrong: the child is on the bus again, so the trip is open again.
    const c = randomUUID();
    await bus.act({ action: "cancel", markId: b, reason: "mistake", stillOnAs: c }, at("07:14"));
    expect((await listTrips(conn.app, s.owner))[0]!.finishedAt).toBeNull();
    // The office puts it right: when she got off, then that the bus was empty.
    await expect(recordLeft(conn.app, s.head, c, { time: "06:30" })).rejects.toThrow(
      "before the child got on",
    );
    await expect(confirmTripFinished(conn.app, s.head, trip!.id)).rejects.toThrow("Esi Mensah");
    await expect(recordLeft(conn.app, s.teacher, c, { time: "07:20" })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await recordLeft(conn.app, s.head, c, { time: "07:20" });
    await confirmTripFinished(conn.app, s.head, trip!.id);
    expect((await listTrips(conn.app, s.owner))[0]).toMatchObject({ finishedAt: expect.any(Date), off: 2 });
    expect(await tripAudit(s)).toEqual([
      "transport.left_recorded",
      "transport.mark_cancelled",
      "transport.trip_finished",
      "transport.trip_finished",
      "transport.trip_reopened",
    ]);
  });

  it("tells the office once about a trip not finished in time, and shows it on the Command Center", async () => {
    const { s, kwame, ama, route } = await busy();
    // The Head teacher and the teacher have notifications on; only the Head teacher manages transport.
    for (const member of [s.head, s.teacher]) {
      const sessionId = randomBytes(32).toString("hex");
      await conn.owner
        .insert(sessions)
        .values({ id: sessionId, userId: member.userId, expiresAt: new Date(Date.now() + 7 * 86_400_000) });
      await saveStaffPushSubscription(conn.app, { sessionId, userId: member.userId }, pushSubscription());
    }
    const alerts = async () =>
      (
        await conn.owner
          .select({ payload: notificationOutbox.payload })
          .from(notificationOutbox)
          .where(
            and(
              eq(notificationOutbox.template, "staff_transport_push"),
              sql`${notificationOutbox.payload}->>'schoolSlug' = ${s.tenant.slug}`,
            ),
          )
      ).map((r) => r.payload);
    const bus = onBus(s, route, "to_school", YESTERDAY);
    const a = randomUUID();
    await bus.board(a, kwame, at("06:42"));
    await bus.leave(a, kwame, at("07:10"));
    await runTripAlerts(conn.app, at("08:59"));
    expect(await alerts()).toHaveLength(0);
    await runTripAlerts(conn.app, at("09:00"));
    await runTripAlerts(conn.app, at("09:02"));
    // One notification, naming no child or route.
    expect(await alerts()).toEqual([{ schoolName: s.tenant.name, schoolSlug: s.tenant.slug }]);
    const count = (who: typeof s.owner) =>
      withTenant(conn.app, { tenantId: s.tenant.id, userId: who.userId }, (tx) =>
        countTripsNotConfirmed(tx, who),
      );
    expect(await count(s.owner)).toBe(1);
    expect((await getOperationsNow(conn.app, s.owner))!.tripsNotConfirmed).toBe(1);
    expect((await getOperationsNow(conn.app, s.bursar))!.tripsNotConfirmed).toBeNull();
    await expect(listTrips(conn.app, s.bursar)).rejects.toBeInstanceOf(ForbiddenError);

    await bus.finish(at("07:12"), at("09:30"));
    expect(await count(s.owner)).toBe(0);
    // A mark made before the finish but arriving after it: a child is still marked on, so it counts again.
    await bus.board(randomUUID(), ama, at("06:50"), at("10:00"));
    expect((await listTrips(conn.app, s.owner))[0]).toMatchObject({ notConfirmed: true, extra: 1 });

    // With no time set for afternoons, the office is never told about them.
    await expect(setFinishTimes(conn.app, s.teacher, {})).rejects.toBeInstanceOf(ForbiddenError);
    await expect(setFinishTimes(conn.app, s.head, { morningFinishBy: "9.30" })).rejects.toThrow();
    await setFinishTimes(conn.app, s.head, { morningFinishBy: "09:30", afternoonFinishBy: "" });
    await onBus(s, route, "from_school", YESTERDAY).board(randomUUID(), kwame, at("15:00"));
    expect((await listTrips(conn.app, s.owner)).find((t) => t.direction === "from_school")).toMatchObject({
      notConfirmed: false,
    });
  });

  it("records a child who is not on the list: found by name, or typed and matched by the office once", async () => {
    const { s, kwame, ama, route } = await busy();
    const phone = await familyPhone(s, ama);
    // A name and class, nothing else; only for staff on trips.
    expect(await searchRiders(conn.app, s.teacher, "ama men")).toEqual([
      { id: ama, name: "Ama Mensah", className: "Basic 4A" },
    ]);
    expect(await searchRiders(conn.app, s.teacher, "a")).toEqual([]);
    expect(await searchRiders(conn.app, s.teacher, "%%")).toEqual([]);
    await expect(searchRiders(conn.app, s.bursar, "ama")).rejects.toBeInstanceOf(ForbiddenError);

    const bus = onBus(s, route);
    const [a, typed] = [randomUUID(), randomUUID()];
    await bus.board(a, ama);
    await bus.act({ action: "board", markId: typed, riderName: "Kwame M." });
    const trip = await getTrip(conn.app, s.teacher, route, "to_school");
    expect(trip.riders.filter((r) => r.extra).map((r) => [r.name, r.studentId, r.state])).toEqual([
      ["Ama Mensah", ama, "on_board"],
      ["Kwame M.", null, "on_board"],
    ]);
    // Her family sees it, though she is on no route; nothing is charged.
    expect((await getParentChild(conn.app, phone, s.tenant.slug, ama))!.transport).toMatchObject({
      route: "Tema Community 25",
      stop: null,
      ride: null,
      today: [expect.objectContaining({ direction: "to_school", leftAt: null })],
    });
    expect(await familyPushes(ama)).toBe(1);
    expect((await listAssignments(conn.app, s.owner)).assignments.map((x) => x.studentId)).not.toContain(ama);

    await expect(matchRider(conn.app, s.teacher, typed, { studentId: kwame })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    await expect(matchRider(conn.app, s.head, typed, { studentId: ama })).rejects.toThrow(
      "already marked on this",
    );
    await matchRider(conn.app, s.head, typed, { studentId: kwame });
    await expect(matchRider(conn.app, s.head, typed, { studentId: kwame })).rejects.toThrow(
      "already been matched",
    );
    const [summary] = await listTrips(conn.app, s.owner);
    expect(summary).toMatchObject({ boarded: 2, extra: 1, toMatch: 0 });
    expect(
      (await getTripRecord(conn.app, s.owner, summary!.id))!.marks.find((m) => m.id === typed),
    ).toMatchObject({ name: "Kwame Mensah", typedName: "Kwame M.", extra: false });
    await expect(
      raw(s, sql`update transport_trip_marks set student_id = ${ama} where id = ${typed}`),
    ).rejects.toThrow();
    // The phone that typed the name still marks that child off.
    expect(await bus.leave(typed)).toMatchObject({ changed: true });
    const file = await exportDataset(conn.app, s.owner, "transport_trips");
    expect(file.rows).toBe(2);
  });

  it("shows staff on the bus the photo of a child on their route, and nobody else's", async () => {
    const { s, kwame, esi, ama, route } = await busy();
    for (const id of [kwame, ama])
      await setStudentPhoto(conn.app, s.owner, id, { filename: "photo.png", bytes: PNG });
    expect((await getRiderPhoto(conn.app, s.teacher, route, kwame))!.mime).toBe("image/png");
    expect(await getRiderPhoto(conn.app, s.teacher, route, esi)).toBeNull();
    // Ama is on no route: no photo until she is marked on this one, and none once that mark is cancelled.
    expect(await getRiderPhoto(conn.app, s.teacher, route, ama)).toBeNull();
    const bus = onBus(s, route);
    const mark = randomUUID();
    await bus.board(mark, ama);
    expect((await getRiderPhoto(conn.app, s.teacher, route, ama))!.mime).toBe("image/png");
    expect((await getTrip(conn.app, s.teacher, route, "to_school")).riders.map((r) => r.hasPhoto)).toEqual([
      true,
      false,
      true,
    ]);
    await bus.act({ action: "cancel", markId: mark, reason: "wrong_child" });
    expect(await getRiderPhoto(conn.app, s.teacher, route, ama)).toBeNull();
    await expect(getRiderPhoto(conn.app, s.bursar, route, kwame)).rejects.toBeInstanceOf(ForbiddenError);
    const other = await school();
    expect(await getRiderPhoto(conn.app, other.teacher, route, kwame)).toBeNull();
  });

  it("drops a child who has left the school from trips, and shows the office the assignment to end", async () => {
    const { s, kwame, esi, route } = await busy();
    await setStudentStatus(conn.app, s.head, esi, "withdrawn", "Moved away");
    expect((await getTrip(conn.app, s.teacher, route, "to_school")).riders.map((r) => r.studentId)).toEqual([
      kwame,
    ]);
    const { assignments } = await listAssignments(conn.app, s.owner);
    expect(assignments.map((a) => [a.studentId, a.leftSchool])).toEqual([
      [kwame, false],
      [esi, true],
    ]);
  });

  it("keeps each school's trips to itself", async () => {
    const { s, kwame, route } = await busy();
    const mark = randomUUID();
    await onBus(s, route).board(mark, kwame);
    const other = await school();
    expect(await listTrips(conn.app, other.owner)).toEqual([]);
    const [trip] = await listTrips(conn.app, s.owner);
    expect(await getTripRecord(conn.app, other.owner, trip!.id)).toBeNull();
    await expect(cancelTripMark(conn.app, other.owner, mark, { reason: "mistake" })).rejects.toThrow(
      "not found",
    );
    await expect(confirmTripFinished(conn.app, other.owner, trip!.id)).rejects.toThrow("not found");
    const seen = await withTenant(
      conn.app,
      { tenantId: other.tenant.id, userId: other.owner.userId },
      async (tx) => [await tx.select().from(transportTrips), await tx.select().from(transportTripMarks)],
    );
    expect(seen).toEqual([[], []]);
  });
});

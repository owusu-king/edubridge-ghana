import { randomBytes, randomUUID } from "node:crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import { addDays } from "@/lib/attendance";
import { cardCode, cardHash } from "@/lib/cards";
import { todayIn } from "@/lib/format";
import { readTap, type TripAction } from "@/lib/transport";
import { ForbiddenError } from "@/server/authz/permissions";
import {
  blockCard,
  getClassCards,
  issueStudentCard,
  listStudentCards,
  openCardForWriting,
  recordCardWritten,
} from "@/server/cards/service";
import { withTenant } from "@/server/db/context";
import { auditEvents, studentCards } from "@/server/db/schema";
import { exportDataset } from "@/server/export/datasets";
import { readParentTransport } from "@/server/transport/trips";
import { setStudentStatus } from "@/server/students/service";
import { SYNC_HANDLERS } from "@/server/sync/handlers";
import { applyOperations } from "@/server/sync/protocol";
import { assignStudent } from "@/server/transport/assignments";
import { saveRoute, saveStop } from "@/server/transport/setup";
import { getTripRecord, listTrips } from "@/server/transport/trip-office";
import { applyTripAction, getTrip, lookUpCard } from "@/server/transport/trips";
import { conn, school, type School } from "../support/mobile-money";

afterAll(async () => {
  await conn.close();
});

const TODAY = todayIn("Africa/Accra");
const YESTERDAY = addDays(TODAY, -1);
const at = (time: string) => new Date(`${YESTERDAY}T${time}:00Z`);
const inSchool = <T>(s: School, work: (tx: Parameters<Parameters<typeof withTenant>[2]>[0]) => Promise<T>) =>
  withTenant(conn.app, { tenantId: s.tenant.id, userId: s.owner.userId }, work);
const raw = (s: School, statement: ReturnType<typeof sql>) => inSchool(s, (tx) => tx.execute(statement));

/** Issues a student's card; its id and the hash a phone makes of it. */
async function giveCard(s: School, studentId: string) {
  await issueStudentCard(conn.app, s.owner, studentId);
  const [card] = await inSchool(s, (tx) =>
    tx
      .select()
      .from(studentCards)
      .where(and(eq(studentCards.studentId, studentId), isNull(studentCards.blockedAt))),
  );
  return { id: card!.id, hash: await cardHash(card!.code) };
}

/** Esi and Kwame ride the route; Ama does not. All three have cards. */
async function setup() {
  const s = await school();
  const kwame = (await s.add("Kwame", s.classA)).id;
  const esi = (await s.add("Esi", s.classA)).id;
  const ama = (await s.add("Ama", s.classB)).id;
  const route = await saveRoute(conn.app, s.owner, { name: "Tema" });
  const stop = await saveStop(conn.app, s.owner, route, { name: "Junction", morningTime: "06:40" });
  for (const studentId of [kwame, esi])
    await assignStudent(conn.app, s.owner, { studentId, stopId: stop, direction: "both" });
  const cards = { kwame: await giveCard(s, kwame), esi: await giveCard(s, esi), ama: await giveCard(s, ama) };
  const act = (action: TripAction, made?: Date, received = made) =>
    applyTripAction(
      conn.app,
      s.teacher,
      { ...action, routeId: route, date: made ? YESTERDAY : TODAY, direction: "to_school" },
      made,
      received,
    );
  return { s, kwame, esi, ama, route, cards, act };
}

describe("cards on the bus (TAP)", () => {
  it("gives the phone only one-way hashes, for this trip's children, and marks by card once (TAP-01, TAP-04, TAP-06)", async () => {
    const { s, esi, kwame, route, cards, act } = await setup();
    const trip = await getTrip(conn.app, s.teacher, route, "to_school");
    expect(new Map(trip.riders.map((r) => [r.studentId, r.card]))).toEqual(
      new Map([
        [esi, cards.esi.hash],
        [kwame, cards.kwame.hash],
      ]),
    );
    const codes = await inSchool(s, (tx) => tx.select({ code: studentCards.code }).from(studentCards));
    expect(codes).toHaveLength(3);
    for (const { code } of codes) expect(JSON.stringify(trip)).not.toContain(code);
    expect(JSON.stringify(trip)).not.toContain(cards.ama.hash);

    const markId = randomUUID();
    const on: TripAction = { action: "board", markId, studentId: esi, method: "nfc", card: cards.esi.hash };
    expect(await act(on)).toMatchObject({ changed: true, markId });
    expect(await act({ ...on, markId: randomUUID() })).toMatchObject({ changed: false, markId });
    const after = await getTrip(conn.app, s.teacher, route, "to_school");
    expect(readTap(after, cards.esi.hash, "on").kind).toBe("already");
    await act({ action: "leave", markId, studentId: esi, method: "qr", card: cards.esi.hash });
    // By name, for the child who forgot the card (TAP-05).
    await act({ action: "board", markId: randomUUID(), studentId: kwame });

    const [run] = await listTrips(conn.app, s.owner);
    const record = (await getTripRecord(conn.app, s.owner, run!.id))!;
    expect(record.marks.find((m) => m.id === markId)).toMatchObject({
      boardedMethod: "nfc",
      leftMethod: "qr",
      blockedCard: false,
    });
    expect(record.marks.find((m) => m.id !== markId)).toMatchObject({
      boardedMethod: "name",
      leftMethod: null,
    });
    expect(run!.blockedCards).toBe(0);

    // Families see that the card was used, or that staff marked the child.
    const family = (studentId: string) =>
      inSchool(s, (tx) => readParentTransport(tx, s.tenant.id, studentId, TODAY));
    expect((await family(esi))!.today).toEqual([
      expect.objectContaining({ boardedByCard: true, leftByCard: true }),
    ]);
    expect((await family(kwame))!.today).toEqual([
      expect.objectContaining({ boardedByCard: false, leftByCard: false }),
    ]);
    const { csv } = await exportDataset(conn.app, s.owner, "transport_trips");
    const [head, ...rows] = csv
      .trim()
      .split("\n")
      .map((line) => line.trim().split(","));
    const column = head!.findIndex((c) => c.includes("Got on marked by"));
    expect(rows.map((r) => r[column]!.replaceAll('"', "")).sort()).toEqual(["name", "nfc"]);
  });

  it("keeps a mark made with a card blocked while the phone was offline, and flags it (TAP-04)", async () => {
    const { s, esi, kwame, route, cards, act } = await setup();
    await blockCard(conn.app, s.owner, cards.esi.id, { reason: "lost", replace: "on" });
    // Read after it was blocked, by a phone that did not know: the office is told. A working card is not flagged.
    const now = new Date();
    const later = new Date(now.getTime() + 1_000);
    const today = (action: TripAction, made: Date) =>
      applyTripAction(
        conn.app,
        s.teacher,
        { ...action, routeId: route, date: TODAY, direction: "to_school" },
        made,
        later,
      );
    const markId = randomUUID();
    await today({ action: "board", markId, studentId: esi, method: "qr", card: cards.esi.hash }, now);
    await today(
      { action: "board", markId: randomUUID(), studentId: kwame, method: "qr", card: cards.kwame.hash },
      now,
    );
    const [run] = await listTrips(conn.app, s.owner);
    expect(run).toMatchObject({ boarded: 2, blockedCards: 1 });
    const record = (await getTripRecord(conn.app, s.owner, run!.id))!;
    expect(record.marks.filter((m) => m.blockedCard).map((m) => m.id)).toEqual([markId]);

    // A phone that has the news refuses the card, and knows whose it was.
    const trip = await getTrip(conn.app, s.teacher, route, "to_school");
    expect(readTap(trip, cards.esi.hash, "off")).toMatchObject({
      kind: "blocked",
      rider: { studentId: esi },
    });
    expect(trip.riders.find((r) => r.studentId === esi)!.card).not.toBe(cards.esi.hash);

    // Yesterday's mark, before it was blocked, is not flagged.
    await act(
      { action: "board", markId: randomUUID(), studentId: esi, method: "qr", card: cards.esi.hash },
      at("06:41"),
      at("06:42"),
    );
    const trips = await listTrips(conn.app, s.owner);
    expect(trips.find((t) => t.onDate === YESTERDAY)!.blockedCards).toBe(0);
  });

  it("takes only the child's own card, and says how a mark was made honestly", async () => {
    const { s, esi, cards, act } = await setup();
    const markId = randomUUID();
    await expect(
      act({ action: "board", markId, studentId: esi, method: "nfc", card: cards.kwame.hash }),
    ).rejects.toMatchObject({ code: "card_not_theirs" });
    await expect(act({ action: "board", markId, studentId: esi, method: "nfc" })).rejects.toThrow();
    await expect(
      act({ action: "board", markId, studentId: esi, method: "name", card: cards.esi.hash }),
    ).rejects.toThrow();
    await act({ action: "board", markId, studentId: esi, method: "nfc", card: cards.esi.hash });
    await act({ action: "leave", markId, studentId: esi });

    // The database keeps it so, whatever the service does.
    await expect(
      raw(s, sql`update transport_trip_marks set boarded_method = 'name' where id = ${markId}`),
    ).rejects.toThrow();
    await expect(
      raw(
        s,
        sql`update transport_trip_marks set left_method = 'nfc', left_card_id = ${cards.esi.id} where id = ${markId}`,
      ),
    ).rejects.toThrow();
  });

  it("keeps a leaver's mark from a saved list as an extra rider, and does not vouch for the card (SID-04)", async () => {
    const { s, esi, cards, act } = await setup();
    await setStudentStatus(conn.app, s.head, esi, "withdrawn", "Moved away");
    expect(await lookUpCard(conn.app, s.teacher, cards.esi.hash)).toMatchObject({ state: "left" });
    await act({ action: "board", markId: randomUUID(), studentId: esi, method: "nfc", card: cards.esi.hash });
    const [run] = await listTrips(conn.app, s.owner);
    expect(run).toMatchObject({ boarded: 1, extra: 1 });
    const record = (await getTripRecord(conn.app, s.owner, run!.id))!;
    expect(record.marks[0]).toMatchObject({ extra: true, leftSchool: true });
  });

  it("says whose a card is only to staff who mark trips, in its own school, and not without end (TAP-03)", async () => {
    const { s, ama, cards } = await setup();
    const other = await setup();
    expect(await lookUpCard(conn.app, s.teacher, cards.ama.hash)).toEqual({
      studentId: ama,
      name: "Ama Mensah",
      className: expect.any(String),
      state: "working",
    });
    await blockCard(conn.app, s.owner, cards.ama.id, { reason: "stolen", replace: "" });
    expect(await lookUpCard(conn.app, s.teacher, cards.ama.hash)).toMatchObject({ state: "blocked" });
    await expect(lookUpCard(conn.app, s.bursar, cards.ama.hash)).rejects.toBeInstanceOf(ForbiddenError);
    expect(await lookUpCard(conn.app, s.teacher, "not a hash")).toBeNull();

    // Another school's card is unknown here, and marking with it is refused.
    expect(await lookUpCard(conn.app, s.teacher, other.cards.esi.hash)).toBeNull();
    await expect(
      other.act({
        action: "board",
        markId: randomUUID(),
        studentId: other.esi,
        method: "nfc",
        card: cards.kwame.hash,
      }),
    ).rejects.toMatchObject({ code: "card_not_theirs" });

    for (let i = 0; i < 29; i++)
      expect(await lookUpCard(conn.app, s.teacher, randomBytes(32).toString("hex"))).toBeNull();
    await expect(lookUpCard(conn.app, s.teacher, cards.kwame.hash)).rejects.toMatchObject({
      code: "too_many_cards",
    });
    // Only for that person.
    expect(await lookUpCard(conn.app, s.head, cards.kwame.hash)).toMatchObject({ state: "working" });
  });

  it("carries how a mark was made through the phone's queue and a cancelled 'got off'", async () => {
    const { s, esi, route, cards } = await setup();
    const [markId, carried] = [randomUUID(), randomUUID()];
    const base = { routeId: route, date: TODAY, direction: "to_school" };
    const op = (seq: number, payload: object) => ({
      id: randomUUID(),
      kind: "transport.trip",
      recordedAt: new Date(Date.now() - 5_000 + seq * 1_000).toISOString(),
      payload: { ...base, ...payload },
    });
    const card = { method: "nfc", card: cards.esi.hash };
    const ops = [
      op(1, { action: "board", markId, studentId: esi, ...card }),
      op(2, { action: "leave", markId, studentId: esi, ...card }),
      op(3, { action: "cancel", markId, reason: "mistake", stillOnAs: carried }),
    ];
    const send = () =>
      applyOperations(conn.app, s.teacher, { deviceId: randomUUID(), operations: ops }, SYNC_HANDLERS);
    await send();
    await send();
    const [run] = await listTrips(conn.app, s.owner);
    const record = (await getTripRecord(conn.app, s.owner, run!.id))!;
    expect(record.marks).toHaveLength(2);
    expect(record.marks.find((m) => m.id === carried)).toMatchObject({ boardedMethod: "nfc", leftAt: null });
  });
});

describe("NFC cards (TAP-07)", () => {
  it("gives the office what to write, and records writing and locking", async () => {
    const { s, esi, cards } = await setup();
    await expect(openCardForWriting(conn.app, s.teacher, cards.esi.id)).rejects.toBeInstanceOf(
      ForbiddenError,
    );
    const other = await setup();
    await expect(openCardForWriting(conn.app, s.owner, other.cards.esi.id)).rejects.toMatchObject({
      code: "not_found",
    });

    const text = await openCardForWriting(conn.app, s.owner, cards.esi.id);
    expect(await cardHash(cardCode(text)!)).toBe(cards.esi.hash);
    await expect(recordCardWritten(conn.app, s.owner, cards.esi.id, true)).rejects.toMatchObject({
      code: "not_written",
    });
    await recordCardWritten(conn.app, s.owner, cards.esi.id, false);
    await recordCardWritten(conn.app, s.owner, cards.esi.id, true);
    expect((await listStudentCards(conn.app, s.owner, esi))[0]).toMatchObject({
      chipWrittenAt: expect.any(Date),
      chipLockedAt: expect.any(Date),
    });
    // Written to another NFC card, which is not locked yet.
    await recordCardWritten(conn.app, s.owner, cards.esi.id, false);
    const row = (await getClassCards(conn.app, s.owner, s.classA)).students.find((x) => x.studentId === esi);
    expect(row!.card!.chipWrittenAt).toBeInstanceOf(Date);
    expect((await listStudentCards(conn.app, s.owner, esi))[0]!.chipLockedAt).toBeNull();

    const audit = await inSchool(s, (tx) =>
      tx.select().from(auditEvents).where(eq(auditEvents.entityId, esi)).orderBy(auditEvents.occurredAt),
    );
    const actions = audit.map((a) => a.action).filter((a) => a.startsWith("card."));
    expect(actions).toEqual(["card.opened_for_writing", "card.written", "card.locked", "card.written"]);
    expect(JSON.stringify(audit)).not.toContain(cardCode(text));

    await blockCard(conn.app, s.owner, cards.esi.id, { reason: "lost", replace: "" });
    await expect(openCardForWriting(conn.app, s.owner, cards.esi.id)).rejects.toMatchObject({
      code: "card_blocked",
    });
  });
});

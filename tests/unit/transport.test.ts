import { describe, expect, it } from "vitest";
import { allowed, PERMISSION_MODULES, type Access } from "@/server/authz/permissions";
import { planBilling, termBillingKey } from "@/server/fees/billing-plan";
import { MODULES } from "@/lib/modules";
import {
  directionAt,
  fareFor,
  ridesOn,
  readTap,
  stillOnBoard,
  tripState,
  withTripActions,
  type TripAction,
  type TripRider,
  type TripView,
} from "@/lib/transport";

describe("transport rules (TRN)", () => {
  it("rides a trip both ways or one way, and charges the stop's fare over the route's (TRN-01c, TRN-02a)", () => {
    expect(ridesOn("both", "to_school")).toBe(true);
    expect(ridesOn("to_school", "from_school")).toBe(false);
    expect(ridesOn("from_school", "from_school")).toBe(true);
    expect(fareFor(45000, null)).toBe(45000);
    expect(fareFor(45000, 30000)).toBe(30000);
    // A stop can be free when the route is not.
    expect(fareFor(45000, 0)).toBe(0);
    expect(fareFor(null, null)).toBeNull();
  });

  it("follows a child from waiting to on the bus to off (TRN-03a)", () => {
    const at = new Date("2026-11-17T06:45:00Z");
    expect(tripState(undefined)).toBe("waiting");
    expect(tripState({ boardedAt: at, leftAt: null })).toBe("on_board");
    expect(tripState({ boardedAt: at, leftAt: new Date("2026-11-17T07:20:00Z") })).toBe("off");
    expect(directionAt(6)).toBe("to_school");
    expect(directionAt(15)).toBe("from_school");
  });

  it("bills the transport item from each student's fare instead of the structure (TRN-02b)", () => {
    const term = "t1";
    const enrolled = [
      { studentId: "a", classId: "c1", levelId: "l1" },
      { studentId: "b", classId: "c1", levelId: "l1" },
    ];
    // The structure also has a level amount for the transport item: ignored while fares decide it.
    const lines = [
      { feeItemId: "tuition", levelId: "l1", classId: null, amountPesewas: 100000 },
      { feeItemId: "bus", levelId: "l1", classId: null, amountPesewas: 99999 },
    ];
    const plan = planBilling(term, enrolled, lines, ["tuition", "bus"], [], () => true, {
      feeItemId: "bus",
      amounts: new Map([["a", 45000]]),
    });
    expect(plan.toCreate).toEqual([
      {
        studentId: "a",
        feeItemId: "tuition",
        amountPesewas: 100000,
        billingKey: termBillingKey(term, "tuition"),
      },
      { studentId: "a", feeItemId: "bus", amountPesewas: 45000, billingKey: termBillingKey(term, "bus") },
      {
        studentId: "b",
        feeItemId: "tuition",
        amountPesewas: 100000,
        billingKey: termBillingKey(term, "tuition"),
      },
    ]);

    // Billed already, then the fare changed and b was taken off: differences, never silent changes.
    const existing = [
      { studentId: "a", billingKey: termBillingKey(term, "tuition"), netPesewas: 100000 },
      { studentId: "a", billingKey: termBillingKey(term, "bus"), netPesewas: 45000 },
      { studentId: "b", billingKey: termBillingKey(term, "tuition"), netPesewas: 100000 },
      { studentId: "b", billingKey: termBillingKey(term, "bus"), netPesewas: 45000 },
    ];
    const again = planBilling(term, enrolled, lines, ["tuition", "bus"], existing, () => true, {
      feeItemId: "bus",
      amounts: new Map([["a", 50000]]),
    });
    expect(again.toCreate).toEqual([]);
    expect(again.differences).toEqual([
      { studentId: "a", feeItemId: "bus", billedPesewas: 45000, structurePesewas: 50000 },
      { studentId: "b", feeItemId: "bus", billedPesewas: 45000, structurePesewas: 0 },
    ]);
  });

  it("gives the office routes, staff on the bus trips, and the Accountant a view (TRN-04)", () => {
    const access = (role: Access["roles"][number]): Access => ({ roles: [role], features: ["transport"] });
    expect(allowed(access("admin"), "transport.manage")).toBe(true);
    expect(allowed(access("bursar"), "transport.view")).toBe(true);
    expect(allowed(access("bursar"), "transport.manage")).toBe(false);
    expect(allowed(access("bursar"), "transport.records")).toBe(false);
    expect(allowed(access("teacher"), "transport.trips")).toBe(true);
    expect(allowed(access("teacher"), "transport.view")).toBe(false);
    expect(allowed({ roles: ["owner"], features: [] }, "transport.view")).toBe(false);
    for (const p of ["transport.view", "transport.manage", "transport.records", "transport.trips"] as const)
      expect(PERMISSION_MODULES[p]).toBe("transport");
    expect(MODULES.transport.routes).toEqual(["transport"]);
  });
});

describe("a trip on the phone (TRN-05 to TRN-09)", () => {
  const rider = (name: string, more: Partial<TripRider> = {}): TripRider => ({
    markId: null,
    studentId: name,
    name,
    className: "Basic 4A",
    stop: "Junction",
    time: "06:40",
    extra: false,
    hasPhoto: false,
    card: null,
    blockedCards: [],
    state: "waiting",
    boardedAt: null,
    leftAt: null,
    markedBy: null,
    ...more,
  });
  const trip: TripView = {
    routeId: "r",
    route: "Route",
    vehicle: null,
    driver: null,
    date: "2026-11-02",
    direction: "to_school",
    riders: [rider("esi"), rider("kofi")],
    finishedAt: null,
    finishedBy: null,
    asOf: "2026-11-02T06:00:00.000Z",
  };
  const at = (time: string) => `2026-11-02T${time}:00.000Z`;
  const done = (...steps: [string, TripAction][]) =>
    withTripActions(
      trip,
      steps.map(([time, payload]) => ({ at: at(time), payload })),
    );
  const on: [string, TripAction] = ["06:40", { action: "board", markId: "m1", studentId: "esi" }];
  const off: [string, TripAction] = ["07:10", { action: "leave", markId: "m1", studentId: "esi" }];

  it("shows what was marked on the phone, and changes nothing when the server's copy already has it", () => {
    const t = done(on, off);
    expect(t.riders[0]).toMatchObject({ state: "off", boardedAt: at("06:40"), leftAt: at("07:10") });
    expect(t.riders[1]!.state).toBe("waiting");
    expect(trip.riders[0]!.state).toBe("waiting");
    const again = withTripActions(t, [
      { at: on[0], payload: on[1] },
      { at: off[0], payload: off[1] },
    ]);
    expect(again).toEqual(t);
  });

  it("cancels the whole mark, or only getting off with the time they got on kept", () => {
    const reason = "mistake" as const;
    expect(done(on, ["06:41", { action: "cancel", markId: "m1", reason }]).riders[0]).toMatchObject({
      state: "waiting",
      markId: null,
      boardedAt: null,
    });
    const still = done(on, off, ["07:12", { action: "cancel", markId: "m1", reason, stillOnAs: "m2" }]);
    expect(still.riders[0]).toMatchObject({
      state: "on_board",
      markId: "m2",
      boardedAt: at("06:40"),
      leftAt: null,
    });
    // Marked again after that, on the new mark.
    expect(
      done(
        on,
        off,
        ["07:12", { action: "cancel", markId: "m1", reason, stillOnAs: "m2" }],
        ["07:20", { action: "leave", markId: "m2", studentId: "esi" }],
      ).riders[0],
    ).toMatchObject({ state: "off", leftAt: at("07:20") });
  });

  it("adds a child who is not listed, found or typed, and takes them away again when cancelled", () => {
    const typed: [string, TripAction] = ["06:45", { action: "board", markId: "m3", riderName: "Yaw B." }];
    const found: [string, TripAction] = [
      "06:46",
      { action: "board", markId: "m4", studentId: "ama", shown: { name: "Ama", className: "KG 2" } },
    ];
    const t = done(typed, found);
    expect(t.riders.slice(2)).toMatchObject([
      { name: "Yaw B.", studentId: null, extra: true, state: "on_board" },
      { name: "Ama", className: "KG 2", extra: true, state: "on_board" },
    ]);
    expect(
      done(typed, ["06:50", { action: "cancel", markId: "m3", reason: "wrong_child" }]).riders,
    ).toHaveLength(2);
  });

  it("finishes only when nobody is on the bus, and opens again when a child gets on after", () => {
    const finish: [string, TripAction] = ["07:15", { action: "finish" }];
    expect(done(on, finish).finishedAt).toBeNull();
    expect(stillOnBoard(done(on)).map((r) => r.name)).toEqual(["esi"]);
    expect(done(on, off, finish).finishedAt).toBe(at("07:15"));
    expect(
      done(on, off, finish, ["07:20", { action: "board", markId: "m5", studentId: "kofi" }]).finishedAt,
    ).toBeNull();
  });

  it("reads a card by the mode staff chose, never by the last tap (TAP-01, TAP-04)", () => {
    const [esi, old, kofi] = ["e".repeat(64), "0".repeat(64), "c".repeat(64)];
    const withCards = (t: TripView) => ({
      ...t,
      riders: t.riders.map((r) =>
        r.name === "esi" ? { ...r, card: esi, blockedCards: [old] } : { ...r, card: kofi },
      ),
    });
    const waiting = withCards(done());
    const aboard = withCards(done(on));
    const gone = withCards(done(on, off));
    const kinds = (t: typeof waiting, hash: string) => [
      readTap(t, hash, "on").kind,
      readTap(t, hash, "off").kind,
    ];
    expect(kinds(waiting, esi)).toEqual(["mark", "not_on"]);
    // Tapped twice while getting on: already on, and never off.
    expect(kinds(aboard, esi)).toEqual(["already", "mark"]);
    expect(kinds(gone, esi)).toEqual(["already", "already"]);
    expect(readTap(aboard, old, "on")).toMatchObject({ kind: "blocked", rider: { name: "esi" } });
    expect(readTap(aboard, "f".repeat(64), "on")).toEqual({ kind: "unlisted" });
  });

  it("knows the card of a child added by card, before the server has the mark", () => {
    const card = "a".repeat(64);
    const shown = { name: "Ama", className: null };
    const t = done([
      "06:46",
      { action: "board", markId: "m9", studentId: "ama", shown, method: "nfc", card },
    ]);
    expect(readTap(t, card, "on")).toMatchObject({ kind: "already", rider: { name: "Ama" } });
    expect(readTap(t, card, "off")).toMatchObject({ kind: "mark", rider: { markId: "m9" } });
  });
});

/** Transport (R4-5): values and rules shared by the server, the pages and the tests. */

export const TRIP_DIRECTIONS = ["to_school", "from_school"] as const;
export type TripDirection = (typeof TRIP_DIRECTIONS)[number];

export const TRIP_DIRECTION_LABELS: Record<TripDirection, string> = {
  to_school: "Morning, to school",
  from_school: "Afternoon, home",
};

export const RIDE_DIRECTIONS = ["both", "to_school", "from_school"] as const;
export type RideDirection = (typeof RIDE_DIRECTIONS)[number];

export const RIDE_DIRECTION_LABELS: Record<RideDirection, string> = {
  both: "Both ways",
  to_school: "To school only",
  from_school: "Home only",
};

/** Whether a child assigned this way rides a trip in this direction. */
export function ridesOn(ride: RideDirection, trip: TripDirection): boolean {
  return ride === "both" || ride === trip;
}

/** The fare for a stop: its own where set, otherwise the route's; null when neither is set (TRN-02a). */
export function fareFor(routeFare: number | null, stopFare: number | null): number | null {
  return stopFare ?? routeFare;
}

/** "06:45": a time of day typed as hours and minutes. */
export const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

export type TripState = "waiting" | "on_board" | "off";

export function tripState(mark: { boardedAt: Date | null; leftAt: Date | null } | undefined): TripState {
  if (!mark?.boardedAt) return "waiting";
  return mark.leftAt ? "off" : "on_board";
}

/** The direction that suits the time of day: before noon, the morning run. */
export function directionAt(hour: number): TripDirection {
  return hour < 12 ? "to_school" : "from_school";
}

// ——— Trips (TRN-05 to TRN-11) ———

/** How a mark was made (TAP-06): by name on the list, or by reading the child's card. */
export const MARK_METHODS = ["name", "qr", "nfc"] as const;
export type MarkMethod = (typeof MARK_METHODS)[number];

export const MARK_METHOD_LABELS: Record<MarkMethod, string> = {
  name: "by name",
  qr: "card scanned",
  nfc: "card tapped",
};

export const MARK_CANCEL_REASONS = ["wrong_child", "mistake", "other"] as const;
export type MarkCancelReason = (typeof MARK_CANCEL_REASONS)[number];

export const MARK_CANCEL_REASON_LABELS: Record<MarkCancelReason, string> = {
  wrong_child: "Marked the wrong child",
  mistake: "Pressed by mistake",
  other: "Something else",
};

/** A trip can be changed from the bus on its day and the two days after, for marks kept on a phone (TRN-05). */
export const TRIP_DAYS_KEPT = 2;
/** By when trips should be finished, until the school chooses (TRN-08); the database has the same defaults. */
export const MORNING_FINISH_BY = "09:00";
export const AFTERNOON_FINISH_BY = "18:00";
/** A mark that arrives later than this sends the family no notification (TRN-11). */
export const LATE_MARK_MINUTES = 30;

/** A child on a trip, as the phone keeps it (times as ISO strings). */
export interface TripRider {
  /** The mark that counts, once there is one. */
  markId: string | null;
  /** Null for a typed name the office has not matched yet. */
  studentId: string | null;
  name: string;
  className: string | null;
  stop: string | null;
  time: string | null;
  /** Not on this route, this way. */
  extra: boolean;
  hasPhoto: boolean;
  /** The one-way hash of their working card's code, and of cards blocked before (TAP-04). */
  card: string | null;
  blockedCards: string[];
  state: TripState;
  boardedAt: string | null;
  leftAt: string | null;
  markedBy: string | null;
}

export interface TripView {
  routeId: string;
  route: string;
  vehicle: string | null;
  driver: string | null;
  date: string;
  direction: TripDirection;
  riders: TripRider[];
  finishedAt: string | null;
  finishedBy: string | null;
  /** When the server read this (ISO). */
  asOf: string;
}

/** One thing staff on the bus do, as sent through the sync protocol (kind "transport.trip"). */
export type TripAction =
  | {
      action: "board";
      markId: string;
      studentId?: string;
      /** For a child staff could not find: the office matches the name later. */
      riderName?: string;
      /** For the phone's own list while the mark waits; the server reads the name itself. */
      shown?: { name: string; className: string | null };
      /** By the child's card, with the hash of its code; by name when left out. */
      method?: MarkMethod;
      card?: string;
    }
  | { action: "leave"; markId: string; studentId?: string; method?: MarkMethod; card?: string }
  | {
      action: "cancel";
      markId: string;
      reason: MarkCancelReason;
      note?: string;
      /** Only "got off" was wrong: the id of the new mark, which keeps the time they got on. */
      stillOnAs?: string;
    }
  | { action: "finish" };

export type TripPayload = TripAction & { routeId: string; date: string; direction: TripDirection };

/** The children still marked on the bus, who must be off before a trip is finished (TRN-07). */
export const stillOnBoard = (trip: Pick<TripView, "riders">): TripRider[] =>
  trip.riders.filter((r) => r.state === "on_board");

/**
 * The trip as it stands on this phone: what the server last said, with what was done here since, in order. Doing
 * the same thing twice changes nothing, so marks already in the server's copy can be laid over it again.
 */
export function withTripActions(trip: TripView, actions: { payload: TripAction; at: string }[]): TripView {
  let next: TripView = { ...trip, riders: trip.riders.map((r) => ({ ...r })) };
  for (const { payload: p, at } of actions) {
    if (p.action === "finish") {
      if (!next.finishedAt && stillOnBoard(next).length === 0)
        next = { ...next, finishedAt: at, finishedBy: null };
      continue;
    }
    if (p.action === "board") {
      const listed = next.riders.find((r) =>
        p.studentId ? r.studentId === p.studentId : r.markId === p.markId,
      );
      if (listed && listed.state !== "waiting") continue;
      const mark = {
        markId: p.markId,
        state: "on_board" as const,
        boardedAt: at,
        leftAt: null,
        markedBy: null,
      };
      if (listed) Object.assign(listed, mark);
      else
        next.riders.push({
          studentId: p.studentId ?? null,
          name: p.shown?.name ?? p.riderName ?? "",
          className: p.shown?.className ?? null,
          stop: null,
          time: null,
          extra: true,
          hasPhoto: false,
          card: p.card ?? null,
          blockedCards: [],
          ...mark,
        });
      // A child got on after the bus was checked: it has to be checked again.
      if (next.finishedAt && at > next.finishedAt) next = { ...next, finishedAt: null, finishedBy: null };
      continue;
    }
    if (p.action === "leave") {
      const rider = next.riders.find(
        (r) =>
          r.state === "on_board" && (r.markId === p.markId || (!!p.studentId && r.studentId === p.studentId)),
      );
      if (rider) Object.assign(rider, { state: "off", leftAt: at });
      continue;
    }
    const rider = next.riders.find((r) => r.markId === p.markId);
    if (!rider) continue;
    if (p.stillOnAs) {
      if (rider.state !== "off") continue;
      Object.assign(rider, { state: "on_board", leftAt: null, markId: p.stillOnAs });
      next = { ...next, finishedAt: null, finishedBy: null };
    } else if (rider.extra) next = { ...next, riders: next.riders.filter((r) => r !== rider) };
    else
      Object.assign(rider, { state: "waiting", markId: null, boardedAt: null, leftAt: null, markedBy: null });
  }
  return next;
}

// ——— Cards on the bus (TAP) ———

/** Staff choose this before taking cards; it is never guessed from the last one (TAP-01). */
export type TapMode = "on" | "off";

export type TapReading =
  /** Mark this child on, or off. */
  | { kind: "mark"; rider: TripRider }
  /** Already on (or already off): nothing changes. */
  | { kind: "already"; rider: TripRider }
  /** Getting off, but not marked as on the bus. */
  | { kind: "not_on"; rider: TripRider }
  /** The card was blocked: staff look at the child and mark them by name. */
  | { kind: "blocked"; rider: TripRider }
  /** Not a card this phone's list knows. */
  | { kind: "unlisted" };

/** What a card means for this trip, by the hash of its code. */
export function readTap(trip: Pick<TripView, "riders">, hash: string, mode: TapMode): TapReading {
  const rider = trip.riders.find((r) => r.card === hash);
  if (!rider) {
    const blocked = trip.riders.find((r) => r.blockedCards.includes(hash));
    return blocked ? { kind: "blocked", rider: blocked } : { kind: "unlisted" };
  }
  if (rider.state === "off") return { kind: "already", rider };
  if (mode === "on") return { kind: rider.state === "waiting" ? "mark" : "already", rider };
  return { kind: rider.state === "on_board" ? "mark" : "not_on", rider };
}

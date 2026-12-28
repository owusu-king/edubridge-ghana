"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { IdCard, UserPlus } from "lucide-react";
import { registerServiceWorker, savePagesForOffline } from "@/components/attendance/offline";
import { useSyncQueue, type SyncAction } from "@/components/sync/use-sync-queue";
import { Alert } from "@/components/ui/alert";
import { StatusText } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/field";
import { Section } from "@/components/ui/layout";
import { RowButtons, RowMenu } from "@/components/ui/row-menu";
import { formatCalendarDate, formatTime, initials, todayIn } from "@/lib/format";
import { newOperationId } from "@/lib/sync/queue";
import {
  MARK_CANCEL_REASONS,
  MARK_CANCEL_REASON_LABELS,
  stillOnBoard,
  TRIP_DIRECTIONS,
  TRIP_DIRECTION_LABELS,
  withTripActions,
  type MarkCancelReason,
  type TripAction,
  type TripRider,
  type TripView,
} from "@/lib/transport";
import { CardTaps, type CardLookup } from "./card-taps";
import { payloadOf, TRIP_SCOPE, WaitingMarks } from "../../waiting-marks";

export type RiderSearch = (
  query: string,
) => Promise<{ id: string; name: string; className: string | null }[]>;

/** How often an open trip asks for what other phones have marked. */
const REFRESH_MS = 60_000;

/**
 * A trip on the phone of staff on the bus. Every mark goes through the phone's queue with the time it was made, so
 * it is the same with and without a connection: shown at once, sent once, and kept until the server has it.
 */
export function TripScreen({
  trip: served,
  school,
  userId,
  timeZone,
  basePath,
  action,
  search,
  lookUpCard,
}: {
  trip: TripView;
  school: string;
  userId: string;
  timeZone: string;
  basePath: string;
  action: SyncAction;
  search: RiderSearch;
  lookUpCard: CardLookup;
}) {
  const router = useRouter();
  const queue = useSyncQueue({ school, userId, scope: TRIP_SCOPE, action });
  const { online, pending, applied, lastApplied } = queue;
  const { routeId, date, direction, asOf } = served;

  // What was done here since the server read the trip, laid over it: first what it has just taken, then what waits.
  const trip = useMemo(
    () =>
      withTripActions(
        served,
        [
          ...applied.filter(
            (op) => op.outcome?.status === "applied" && String(op.outcome.result.at ?? "") > asOf,
          ),
          ...pending,
        ]
          .map((op) => ({ payload: payloadOf(op), at: op.recordedAt }))
          .filter(({ payload: p }) => p.routeId === routeId && p.date === date && p.direction === direction),
      ),
    [served, applied, pending, asOf, routeId, date, direction],
  );

  // A copy kept from an earlier day must never be marked as if it were today's.
  const [day, setDay] = useState(date);
  useEffect(() => {
    const check = () => setDay(todayIn(timeZone));
    const first = setTimeout(check, 0);
    const timer = setInterval(check, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [timeZone]);
  const otherDay = day !== date;

  // Keeps this route's two trips and the list of trips ready to open without a connection, and this one up to date.
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    registerServiceWorker();
    const start = setTimeout(async () => {
      if (!navigator.onLine) return;
      await navigator.serviceWorker?.ready;
      const pages = TRIP_DIRECTIONS.map((d) => `${basePath}/trips/${routeId}/${d}`);
      setSaved(await savePagesForOffline([...pages, `${basePath}/trips`]));
    }, 0);
    return () => clearTimeout(start);
  }, [basePath, routeId]);
  useEffect(() => {
    if (!lastApplied.length) return;
    const later = setTimeout(
      () => void savePagesForOffline([`${basePath}/trips/${routeId}/${direction}`]),
      1_000,
    );
    return () => clearTimeout(later);
  }, [lastApplied, basePath, routeId, direction]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (navigator.onLine && document.visibilityState === "visible") router.refresh();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [router]);

  const act = (what: TripAction, label: string) =>
    void queue.add({ kind: "transport.trip", payload: { ...what, routeId, date, direction }, label });

  const offLabel = direction === "to_school" ? "At school" : "Got off";
  const aboard = stillOnBoard(trip);
  const off = trip.riders.filter((r) => r.state === "off").length;
  const marked = aboard.length + off;
  const [cancelling, setCancelling] = useState<TripRider | null>(null);
  const [dialog, setDialog] = useState<"add" | "finish" | "cards" | null>(null);
  const time = (iso: string) => formatTime(new Date(iso), timeZone);

  return (
    <Section
      title={`${trip.route} · ${TRIP_DIRECTION_LABELS[direction]}`}
      description={[
        formatCalendarDate(date),
        trip.vehicle && `${trip.vehicle}${trip.driver ? `, ${trip.driver}` : ""}`,
        `${aboard.length} on the bus, ${off} ${direction === "to_school" ? "at school" : "off"}`,
      ]
        .filter(Boolean)
        .join(" · ")}
      aside={
        otherDay ? undefined : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setDialog("cards")}>
              <IdCard aria-hidden="true" />
              Take cards
            </Button>
            <Button variant="secondary" onClick={() => setDialog("add")}>
              <UserPlus aria-hidden="true" />
              Add a child
            </Button>
          </div>
        )
      }
    >
      {otherDay && (
        <Alert tone="critical">
          This list is for {formatCalendarDate(date)}, not today, so it cannot be marked.{" "}
          {online ? (
            <button type="button" className="font-medium underline" onClick={() => location.reload()}>
              Open today&apos;s trip
            </button>
          ) : (
            "Connect to the internet to open today's trip."
          )}
        </Alert>
      )}
      <WaitingMarks queue={queue} online={online} />
      {trip.finishedAt && (
        <Alert tone="positive">
          Finished at {time(trip.finishedAt)}
          {trip.finishedBy ? ` by ${trip.finishedBy}` : ""}: the bus was checked and is empty.
        </Alert>
      )}

      {trip.riders.length === 0 ? (
        <p className="text-base text-ink-3">
          Nobody rides this route this way this term. Use Add a child for anyone who gets on.
        </p>
      ) : (
        // A list, not a table: this is used on a phone, on a moving bus.
        <ul
          aria-label="Children on this trip"
          className="divide-y divide-line rounded-lg border border-line bg-surface"
        >
          {trip.riders.map((r) => (
            <li key={r.studentId ?? r.markId} className="flex items-center gap-3 px-3 py-3 sm:px-5">
              <RiderPhoto rider={r} src={`${basePath}/photos/${routeId}/${r.studentId}`} online={online} />
              <div className="min-w-0 flex-1">
                <p className="text-base font-medium text-ink">{r.name}</p>
                <p className="text-sm text-ink-3">
                  {(r.extra
                    ? [
                        r.studentId ? "Not usually on this trip" : "Name typed, for the office to match",
                        r.className,
                      ]
                    : [r.stop, r.time, r.className]
                  )
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {r.state === "on_board" && (
                  <p className="mt-0.5 text-sm">
                    <StatusText tone="caution">On the bus since {time(r.boardedAt!)}</StatusText>
                  </p>
                )}
                {r.state === "off" && (
                  <p className="mt-0.5 text-sm">
                    <StatusText tone="positive">
                      {offLabel} {time(r.leftAt!)}
                    </StatusText>
                  </p>
                )}
              </div>
              {!otherDay && (
                <RowButtons>
                  {r.state === "waiting" && (
                    <Button
                      aria-label={`${r.name} is on the bus`}
                      onClick={() =>
                        act(
                          { action: "board", markId: newOperationId(), studentId: r.studentId! },
                          `${r.name}, on the bus`,
                        )
                      }
                    >
                      On the bus
                    </Button>
                  )}
                  {r.state === "on_board" && (
                    <Button
                      variant="secondary"
                      aria-label={`${r.name} ${direction === "to_school" ? "is at school" : "got off"}`}
                      onClick={() =>
                        act(
                          {
                            action: "leave",
                            markId: r.markId!,
                            ...(r.studentId ? { studentId: r.studentId } : {}),
                          },
                          `${r.name}, ${offLabel.toLowerCase()}`,
                        )
                      }
                    >
                      {offLabel}
                    </Button>
                  )}
                  {r.state !== "waiting" && (
                    <RowMenu
                      label={`More for ${r.name}`}
                      items={[{ label: "Cancel a mark", onSelect: () => setCancelling(r), danger: true }]}
                    />
                  )}
                </RowButtons>
              )}
            </li>
          ))}
        </ul>
      )}

      {!otherDay && marked > 0 && !trip.finishedAt && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Button onClick={() => setDialog("finish")}>Finish trip</Button>
          <p className="text-sm text-ink-3">When everyone is off and you have checked the bus.</p>
        </div>
      )}
      <p className="text-sm text-ink-3">
        Each mark tells the child&apos;s family, if the school has it on.
        {saved && online && " This trip is saved on this phone and opens without a connection."}
      </p>

      {dialog === "cards" && !otherDay && (
        <CardTaps
          trip={trip}
          online={online}
          timeZone={timeZone}
          photoPath={`${basePath}/photos/${routeId}`}
          act={act}
          lookUp={lookUpCard}
          onByName={() => setDialog(null)}
          onAddChild={() => setDialog("add")}
        />
      )}
      {dialog === "add" && (
        <AddChildDialog
          online={online}
          search={search}
          onClose={() => setDialog(null)}
          onAdd={(child) => {
            act(
              child.id
                ? {
                    action: "board",
                    markId: newOperationId(),
                    studentId: child.id,
                    shown: { name: child.name, className: child.className },
                  }
                : { action: "board", markId: newOperationId(), riderName: child.name },
              `${child.name}, on the bus`,
            );
            setDialog(null);
          }}
        />
      )}
      {dialog === "finish" && (
        <FinishDialog
          aboard={aboard}
          onClose={() => setDialog(null)}
          onFinish={() => {
            act({ action: "finish" }, `${trip.route}, finished`);
            setDialog(null);
          }}
        />
      )}
      {cancelling && (
        <CancelDialog
          rider={cancelling}
          offLabel={offLabel}
          onClose={() => setCancelling(null)}
          onCancel={(reason, note, stillOn) => {
            act(
              {
                action: "cancel",
                markId: cancelling.markId!,
                reason,
                ...(note ? { note } : {}),
                ...(stillOn ? { stillOnAs: newOperationId() } : {}),
              },
              `${cancelling.name}, mark cancelled`,
            );
            setCancelling(null);
          }}
        />
      )}
    </Section>
  );
}

/** The child's photo while connected (it is never kept on the phone), else their initials. */
function RiderPhoto({ rider, src, online }: { rider: TripRider; src: string; online: boolean }) {
  const [failed, setFailed] = useState(false);
  if (rider.hasPhoto && rider.studentId && online && !failed)
    return (
      // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
      <img
        src={src}
        alt={`Photo of ${rider.name}`}
        onError={() => setFailed(true)}
        className="size-11 shrink-0 rounded-md border border-line object-cover"
      />
    );
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-11 shrink-0 items-center justify-center rounded-md bg-subtle text-sm font-medium text-ink-2"
    >
      {initials(rider.name)}
    </span>
  );
}

type Found = { id: string | null; name: string; className: string | null };

/** A child who is not on the list (TRN-09): found by name and confirmed, or typed for the office to match. */
function AddChildDialog({
  online,
  search,
  onClose,
  onAdd,
}: {
  online: boolean;
  search: RiderSearch;
  onClose: () => void;
  onAdd: (child: Found) => void;
}) {
  const [text, setText] = useState("");
  const [result, setResult] = useState<{ for: string; found: Found[] } | null>(null);
  const [chosen, setChosen] = useState<Found | null>(null);
  const asked = useRef("");
  const name = text.trim();

  useEffect(() => {
    if (!online || name.length < 2) return;
    asked.current = name;
    const wait = setTimeout(async () => {
      try {
        const found = await search(name);
        if (asked.current === name) setResult({ for: name, found });
      } catch {
        // The connection dropped: the name can still be typed.
      }
    }, 300);
    return () => clearTimeout(wait);
  }, [name, online, search]);

  const found = online && result?.for === name ? result.found : null;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={chosen ? "Is this the child?" : "Add a child"}
      description={
        chosen
          ? undefined
          : "For a child who got on but is not on this list. They are not charged for the bus."
      }
      footer={
        chosen ? (
          <>
            <Button variant="ghost" onClick={() => setChosen(null)}>
              Back
            </Button>
            <Button onClick={() => onAdd(chosen)}>Yes, on the bus</Button>
          </>
        ) : undefined
      }
    >
      {chosen ? (
        <p className="text-base text-ink">
          <span className="font-medium">{chosen.name}</span>
          <span className="block text-sm text-ink-3">
            {chosen.id
              ? (chosen.className ?? "No class this term")
              : "Typed name. The office will say which student this is."}
          </span>
        </p>
      ) : (
        <div className="space-y-4">
          <Field
            label="Child's name"
            description={
              online ? undefined : "No connection: type the full name, and the office will match it."
            }
          >
            {(p) => (
              <Input
                {...p}
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={120}
                autoComplete="off"
                autoFocus
              />
            )}
          </Field>
          {found && found.length > 0 && (
            <ul className="divide-y divide-line rounded-md border border-line" aria-label="Students found">
              {found.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 px-3 py-3 text-left text-base hover:bg-subtle"
                    onClick={() => setChosen(s)}
                  >
                    <span className="text-ink">{s.name}</span>
                    <span className="text-sm text-ink-3">{s.className ?? "No class"}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {name.length >= 2 && (!online || found) && (
            <div className="space-y-2">
              <p className="text-sm text-ink-3">
                {!online
                  ? "The office will match the name to a student."
                  : found!.length
                    ? "Not one of these? Add the name as typed."
                    : "Nobody at the school has this name. Add it as typed, and the office will check."}
              </p>
              <Button variant="secondary" onClick={() => setChosen({ id: null, name, className: null })}>
                Use “{name}”
              </Button>
            </div>
          )}
        </div>
      )}
    </Dialog>
  );
}

/** Finishing (TRN-07): not while a child is marked on the bus; then staff say they checked it. */
function FinishDialog({
  aboard,
  onClose,
  onFinish,
}: {
  aboard: TripRider[];
  onClose: () => void;
  onFinish: () => void;
}) {
  const [checked, setChecked] = useState(false);
  if (aboard.length)
    return (
      <Dialog
        open
        onOpenChange={(open) => !open && onClose()}
        title="Some children are still on the bus"
        footer={<Button onClick={onClose}>Back to the list</Button>}
      >
        <p className="text-base text-ink">Mark each one off first, or cancel a mark made by mistake:</p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-base font-medium text-ink">
          {aboard.map((r) => (
            <li key={r.markId}>{r.name}</li>
          ))}
        </ul>
      </Dialog>
    );
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title="Finish this trip"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button disabled={!checked} onClick={onFinish}>
            Finish trip
          </Button>
        </>
      }
    >
      <label className="flex items-start gap-3 text-base text-ink">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-1 size-5 accent-accent"
        />
        I walked to the back of the bus, looked at every seat, and no child is on it.
      </label>
    </Dialog>
  );
}

/** Cancelling a mark made by mistake (TRN-06). It is kept, with the reason. */
function CancelDialog({
  rider,
  offLabel,
  onClose,
  onCancel,
}: {
  rider: TripRider;
  offLabel: string;
  onClose: () => void;
  onCancel: (reason: MarkCancelReason, note: string, stillOn: boolean) => void;
}) {
  const isOff = rider.state === "off";
  const [stillOn, setStillOn] = useState(isOff);
  const [reason, setReason] = useState<MarkCancelReason>("mistake");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | undefined>();
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Cancel a mark for ${rider.name}`}
      description="The cancelled mark is kept, with your name and the reason."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="danger"
            onClick={() => {
              if (reason === "other" && !note.trim()) return setError("Say what went wrong.");
              onCancel(reason, note.trim(), stillOn);
            }}
          >
            Cancel the mark
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        {isOff && (
          <Choices
            legend="What is wrong?"
            name="what"
            value={stillOn ? "off" : "both"}
            onChange={(v) => setStillOn(v === "off")}
            options={[
              { value: "off", label: `Only “${offLabel}”: they are still on the bus` },
              { value: "both", label: "They were never on the bus" },
            ]}
          />
        )}
        <Choices
          legend="Why?"
          name="reason"
          value={reason}
          onChange={(v) => setReason(v as MarkCancelReason)}
          options={MARK_CANCEL_REASONS.map((value) => ({ value, label: MARK_CANCEL_REASON_LABELS[value] }))}
        />
        {reason === "other" && (
          <Field label="What went wrong" error={error}>
            {(p) => <Input {...p} value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />}
          </Field>
        )}
      </div>
    </Dialog>
  );
}

function Choices({
  legend,
  name,
  value,
  options,
  onChange,
}: {
  legend: string;
  name: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset className="space-y-2.5">
      <legend className="mb-1.5 text-sm font-medium text-ink">{legend}</legend>
      {options.map((o) => (
        <label key={o.value} className="flex items-start gap-3 text-base text-ink">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={o.value === value}
            onChange={() => onChange(o.value)}
            className="mt-1 size-4 accent-accent"
          />
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

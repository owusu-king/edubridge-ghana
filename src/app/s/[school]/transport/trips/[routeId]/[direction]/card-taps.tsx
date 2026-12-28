"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, Nfc } from "lucide-react";
import { CameraReader } from "@/components/cards/camera-reader";
import { listenForCards, nfcProblem, useNfcSupported } from "@/components/cards/nfc";
import { readySound, signal, type TapSignal } from "@/components/cards/signals";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { cardCode, cardHash } from "@/lib/cards";
import { formatTime } from "@/lib/format";
import { newOperationId } from "@/lib/sync/queue";
import {
  readTap,
  stillOnBoard,
  type MarkMethod,
  type TapMode,
  type TripAction,
  type TripRider,
  type TripView,
} from "@/lib/transport";

type Child = { studentId: string; name: string; className: string | null };
/** Whose card one that is not on this trip's list is; null for a card the school never issued. */
export type CardLookup = (
  hash: string,
) => Promise<
  | { ok: true; card: (Child & { state: "working" | "blocked" | "left" }) | null }
  | { ok: false; message: string }
>;

/** The same card seen again within this time is one reading: a camera sees a card many times a second. */
const SAME_CARD_MS = 1_500;

interface Result {
  signal: TapSignal;
  headline: string;
  name?: string;
  detail?: string;
  /** The child's photo, while connected. */
  photo?: string;
  /** Staff must answer before the next card is read, so no child is passed over (mark by name, or an extra child). */
  ask?: { label: string; onYes: () => void };
}

const TONES: Record<TapSignal, string> = {
  accepted: "border-positive/30 bg-positive-soft text-positive",
  already: "border-accent/30 bg-accent-soft text-accent",
  not_on_route: "border-caution/30 bg-caution-soft text-caution",
  blocked: "border-critical/30 bg-critical-soft text-critical",
  unknown: "border-critical/30 bg-critical-soft text-critical",
};

/**
 * Taking children's cards one after another (TAP-01 to TAP-05). Staff say first whether children are getting on or
 * off; a card never decides that, so one read twice cannot take a child off the bus. Marks go through the same queue
 * as marks made by name, so this works the same with no connection.
 */
export function CardTaps({
  trip,
  online,
  timeZone,
  photoPath,
  act,
  lookUp,
  onByName,
  onAddChild,
}: {
  trip: TripView;
  online: boolean;
  timeZone: string;
  photoPath: string;
  act: (action: TripAction, label: string) => void;
  lookUp: CardLookup;
  /** Back to the list, to mark by name. */
  onByName: () => void;
  onAddChild: () => void;
}) {
  const nfc = useNfcSupported();
  const [mode, setMode] = useState<TapMode | null>(null);
  const [nfcState, setNfcState] = useState<"off" | "starting" | "on" | { problem: string }>("off");
  const [camera, setCamera] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [checking, setChecking] = useState(false);

  const listening = useRef<AbortController | null>(null);
  useEffect(() => () => listening.current?.abort(), []);
  // Keeps the screen on, as a locked phone reads nothing.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      const got = await navigator.wakeLock?.request("screen").catch(() => null);
      if (closed) void got?.release();
      else lock = got ?? null;
    };
    void ask();
    document.addEventListener("visibilitychange", ask);
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", ask);
      void lock?.release();
    };
  }, []);

  const offWord = trip.direction === "to_school" ? "At school" : "Got off";
  const show = (next: Result) => {
    setResult(next);
    signal(next.signal);
  };
  const time = (iso: string | null) => (iso ? ` at ${formatTime(new Date(iso), timeZone)}` : "");
  const describe = (r: TripRider) => ({
    name: r.name,
    detail: [r.className, r.extra ? "Not usually on this trip" : r.stop].filter(Boolean).join(" · "),
    photo: r.hasPhoto && online ? `${photoPath}/${r.studentId}` : undefined,
  });

  function markOn(child: Child, by: { method: MarkMethod; card?: string }) {
    const { studentId, name, className } = child;
    act(
      { action: "board", markId: newOperationId(), studentId, shown: { name, className }, ...by },
      `${name}, on the bus`,
    );
  }
  function markOff(rider: TripRider, by: { method: MarkMethod; card?: string }) {
    act(
      { action: "leave", markId: rider.markId!, studentId: rider.studentId!, ...by },
      `${rider.name}, ${offWord.toLowerCase()}`,
    );
  }

  async function take(hash: string, method: MarkMethod, how: TapMode) {
    const reading = readTap(trip, hash, how);
    if (reading.kind === "unlisted") return takeUnlisted(hash, method, how);
    const { rider } = reading;
    const child = { studentId: rider.studentId!, name: rider.name, className: rider.className };
    if (reading.kind === "mark") {
      if (how === "on") markOn(child, { method, card: hash });
      else markOff(rider, { method, card: hash });
      show({ signal: "accepted", headline: how === "on" ? "On the bus" : offWord, ...describe(rider) });
    } else if (reading.kind === "already") {
      const headline =
        rider.state === "on_board"
          ? `Already on${time(rider.boardedAt)}`
          : `Already ${trip.direction === "to_school" ? "at school" : "got off"}${time(rider.leftAt)}`;
      show({ signal: "already", headline, ...describe(rider) });
    } else if (reading.kind === "not_on") {
      show({ signal: "not_on_route", headline: "Not marked as on the bus", ...describe(rider) });
    } else {
      const markable = how === "on" ? rider.state === "waiting" : rider.state === "on_board";
      show({
        signal: "blocked",
        headline: "This card is blocked",
        ...describe(rider),
        ask: markable
          ? {
              label:
                how === "on"
                  ? `It is ${rider.name}: on the bus`
                  : `It is ${rider.name}: ${offWord.toLowerCase()}`,
              onYes: () => {
                if (how === "on") markOn(child, { method: "name" });
                else markOff(rider, { method: "name" });
                show({
                  signal: "accepted",
                  headline: how === "on" ? "On the bus" : offWord,
                  ...describe(rider),
                });
              },
            }
          : undefined,
      });
    }
  }

  /** A card that is not on this trip's list: whose it is can only be asked with a connection. */
  async function takeUnlisted(hash: string, method: MarkMethod, how: TapMode) {
    const byName = "Mark the child by name.";
    if (!online)
      return show({
        signal: "unknown",
        headline: "Not on this trip's list",
        detail: `No connection to check whose card it is. ${byName}`,
      });
    // The last child's name must not stand there as if this card were theirs.
    setResult(null);
    setChecking(true);
    const found = await lookUp(hash).catch(() => ({
      ok: false as const,
      message: "Whose card this is could not be checked.",
    }));
    setChecking(false);
    if (!found.ok)
      return show({
        signal: "unknown",
        headline: "Not on this trip's list",
        detail: `${found.message} ${byName}`,
      });
    const { card } = found;
    if (!card)
      return show({
        signal: "unknown",
        headline: "Unknown card",
        detail: `Not a card from this school. ${byName}`,
      });
    const child = { studentId: card.studentId, name: card.name, className: card.className };
    if (card.state === "left")
      return show({
        signal: "blocked",
        headline: "No longer at the school",
        name: card.name,
        detail: "The card does not work. If this child is on the bus, add them by name and tell the office.",
      });
    if (how === "off")
      return show({
        signal: "not_on_route",
        headline: "Not marked as on the bus",
        name: card.name,
        detail: card.className ?? undefined,
      });
    const blocked = card.state === "blocked";
    show({
      signal: blocked ? "blocked" : "not_on_route",
      headline: blocked ? "This card is blocked" : "Not on this route",
      name: card.name,
      detail: card.className ?? undefined,
      ask: {
        label: `${blocked ? `It is ${card.name}` : "Take them anyway"}: on the bus`,
        onYes: () => {
          markOn(child, blocked ? { method: "name" } : { method, card: hash });
          show({
            signal: "accepted",
            headline: "On the bus",
            name: card.name,
            detail: [card.className, "Not usually on this trip"].filter(Boolean).join(" · "),
          });
        },
      },
    });
  }

  const last = useRef({ text: "", at: 0 });
  const busy = useRef(false);
  async function read(text: string, method: MarkMethod) {
    const now = Date.now();
    const same = text === last.current.text && now - last.current.at < SAME_CARD_MS;
    if (same) {
      last.current.at = now;
      return;
    }
    if (busy.current || result?.ask || !mode) return;
    last.current = { text, at: now };
    const code = cardCode(text);
    if (!code)
      return show({
        signal: "unknown",
        headline: "Not a student card",
        detail: "Try the card again, or mark the child by name.",
      });
    busy.current = true;
    try {
      await take(await cardHash(code), method, mode);
    } finally {
      busy.current = false;
    }
  }
  // NFC goes on listening while the list changes under it.
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });

  async function startNfc() {
    listening.current?.abort();
    const listener = (listening.current = new AbortController());
    setNfcState("starting");
    try {
      await listenForCards((text) => void latest.current(text, "nfc"), listener.signal);
      if (!listener.signal.aborted) setNfcState("on");
    } catch (error) {
      if (listener.signal.aborted) return;
      setNfcState({ problem: nfcProblem(error) });
      setCamera(true);
    }
  }

  function choose(next: TapMode) {
    readySound();
    setMode(next);
    setResult(null);
    if (mode) return;
    if (nfc) void startNfc();
    else setCamera(true);
  }

  const aboard = stillOnBoard(trip).length;
  const off = trip.riders.filter((r) => r.state === "off").length;
  return (
    <Dialog
      open
      onOpenChange={(open) => !open && onByName()}
      title="Take cards"
      description={`${aboard} on the bus, ${off} ${trip.direction === "to_school" ? "at school" : "off"}`}
      footer={
        <Button variant="secondary" onClick={onByName}>
          Mark by name
        </Button>
      }
    >
      {/* One height for every result, so the buttons stay where the thumb expects them. */}
      <div className="min-h-88 space-y-4">
        <div role="group" aria-label="What the children are doing" className="grid grid-cols-2 gap-2">
          {(["on", "off"] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => choose(m)}
              className={cn(
                "h-12 rounded-lg border text-md font-medium transition-colors",
                mode === m
                  ? "border-accent bg-accent text-white"
                  : "border-line-strong bg-surface text-ink hover:bg-subtle",
              )}
            >
              {m === "on" ? "Getting on" : "Getting off"}
            </button>
          ))}
        </div>

        <div role="status" className="min-h-32">
          {result ? (
            <div
              className={cn("flex min-h-32 items-center gap-4 rounded-lg border p-4", TONES[result.signal])}
            >
              {result.photo && (
                // eslint-disable-next-line @next/next/no-img-element -- private, access-checked route
                <img
                  key={result.photo}
                  src={result.photo}
                  alt=""
                  onError={(e) => (e.currentTarget.hidden = true)}
                  className="size-20 shrink-0 rounded-md object-cover"
                />
              )}
              <div className="min-w-0">
                <p className="text-md font-semibold">{result.headline}</p>
                {result.name && <p className="text-xl font-semibold break-words text-ink">{result.name}</p>}
                {result.detail && <p className="text-base text-ink-2">{result.detail}</p>}
              </div>
            </div>
          ) : (
            <p className="flex min-h-32 items-center justify-center rounded-lg border border-line bg-subtle p-4 text-center text-base text-ink-2">
              {checking
                ? "Checking whose card this is…"
                : !mode
                  ? "Choose Getting on or Getting off, then take the cards one after another."
                  : nfcState === "on"
                    ? "Hold a card to the back of the phone."
                    : "Hold a card's square code in front of the camera."}
            </p>
          )}
        </div>
        {result?.ask && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={result.ask.onYes} className="h-auto min-h-10 py-2 whitespace-normal">
              {result.ask.label}
            </Button>
            <Button variant="secondary" onClick={() => setResult(null)}>
              Next card
            </Button>
          </div>
        )}
        {result?.signal === "unknown" && mode === "on" && (
          <Button variant="secondary" onClick={onAddChild}>
            Add a child by name
          </Button>
        )}

        {mode && typeof nfcState === "object" && (
          <p className="text-sm text-ink-2">
            {nfcState.problem}{" "}
            <button
              type="button"
              className="font-medium text-accent underline"
              onClick={() => void startNfc()}
            >
              Try again
            </button>
          </p>
        )}
        {mode && nfcState === "on" && (
          <div className="flex items-center justify-between gap-3">
            <p className="flex items-center gap-2 text-sm text-ink-2">
              <Nfc aria-hidden="true" className="size-4 shrink-0" />
              Ready. Keep this page open.
            </p>
            <Button variant="ghost" size="sm" onClick={() => setCamera((c) => !c)}>
              <Camera aria-hidden="true" />
              {camera ? "Stop the camera" : "Use the camera"}
            </Button>
          </div>
        )}
        {mode && camera && <CameraReader onRead={(text) => void read(text, "qr")} />}
      </div>
    </Dialog>
  );
}

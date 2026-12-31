"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  canLockCards,
  listenForCards,
  lockCard,
  nfcProblem,
  useNfcSupported,
  writeToCard,
} from "@/components/cards/nfc";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import type { FormState } from "@/web/forms";

type Step =
  | "start"
  /** Asking for permission, and for what to write. */
  | "prepare"
  /** Waiting for a blank card. */
  | "write"
  /** The card already holds something. */
  | "used"
  /** Written: waiting for the same card, to read it back. */
  | "check"
  | "done"
  | "confirm_lock"
  | "lock"
  | "locked";

const TELL: Record<Step, string> = {
  start:
    "Use a blank NFC card (NTAG213 or NTAG215). If it has a name printed on it, check it is this student's.",
  prepare: "Getting ready…",
  write: "Hold the blank card flat against the back of the phone.",
  used: "This card is not blank. It may hold another student's code.",
  check: "Written. Lift the card, then tap it again to check.",
  done: "Card checked and ready.",
  confirm_lock:
    "Locking is permanent: nobody can change the card, and it can never be used for another student.",
  lock: "Tap the same card again and hold it still.",
  locked: "Card locked and ready.",
};

/**
 * Writes a student's code to an NFC card, reads it back, and can lock it (TAP-07). Only Chrome on an Android phone can;
 * nothing is shown elsewhere.
 */
export function WriteCard({
  student,
  openCard,
  record,
}: {
  student: string;
  /** What to write. */
  openCard: () => Promise<FormState<string>>;
  record: (locked: boolean) => Promise<FormState>;
}) {
  const supported = useNfcSupported();
  const [open, setOpen] = useState(false);
  if (!supported) return null;
  return (
    <>
      <Button
        variant="secondary"
        size="sm"
        aria-label={`Write ${student}'s card`}
        onClick={() => setOpen(true)}
      >
        Write
      </Button>
      {open && (
        <WriteDialog student={student} openCard={openCard} record={record} onClose={() => setOpen(false)} />
      )}
    </>
  );
}

function WriteDialog({
  student,
  openCard,
  record,
  onClose,
}: {
  student: string;
  openCard: () => Promise<FormState<string>>;
  record: (locked: boolean) => Promise<FormState>;
  onClose: () => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("start");
  const [error, setError] = useState<string | null>(null);
  const text = useRef("");
  const nfc = useRef<AbortController | null>(null);
  // What the reader does with a card depends on the step at that moment, not when it was started.
  const now = useRef<Step>("start");
  const go = (next: Step) => {
    now.current = next;
    setError(null);
    setStep(next);
  };
  useEffect(() => () => nfc.current?.abort(), []);

  const fail = (message: string, back: Step) => {
    now.current = back;
    setStep(back);
    setError(message);
  };

  async function onRead(read: string) {
    if (now.current !== "check") return;
    if (read !== text.current) return setError("Not this student's code. Try again, or use another card.");
    const saved = await record(false).catch(() => null);
    if (saved?.status !== "success")
      return setError(saved?.message ?? "Written, but not saved: no connection. Tap the card again.");
    go("done");
    router.refresh();
  }

  async function write(overwrite: boolean) {
    try {
      go("prepare");
      if (!nfc.current) {
        const controller = new AbortController();
        // Asks for permission, which must come straight from the tap on the button.
        await listenForCards((read) => void onRead(read), controller.signal);
        nfc.current = controller;
      }
      if (!text.current) {
        const card = await openCard().catch(() => null);
        if (!card?.data) return fail(card?.message ?? "No connection. Try again.", "start");
        text.current = card.data;
      }
    } catch (e) {
      return fail(nfcProblem(e), "start");
    }
    try {
      go("write");
      await writeToCard(text.current, overwrite, nfc.current!.signal);
      go("check");
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "AbortError") return;
      // Permission was given above, so this is the card saying it is not empty.
      if (name === "NotAllowedError" && !overwrite) return go("used");
      fail(
        name === "NotSupportedError"
          ? "This card cannot be written. It may be locked or the wrong type."
          : "The card moved or cannot be written. Try again.",
        "start",
      );
    }
  }

  async function lock() {
    go("lock");
    try {
      await lockCard(nfc.current!.signal);
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
      return fail("Not locked, but the card still works. Try again or leave it unlocked.", "confirm_lock");
    }
    const saved = await record(true).catch(() => null);
    go("locked");
    if (saved?.status !== "success")
      setError("Card locked, but EduBridge could not record it: no connection.");
    router.refresh();
  }

  const waiting = step === "write" || step === "check" || step === "lock";
  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onClose()}
      title={`Write ${student}'s card`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            {step === "done" || step === "locked" ? "Close" : "Cancel"}
          </Button>
          {step === "start" && <Button onClick={() => void write(false)}>Write a card</Button>}
          {step === "used" && (
            <>
              <Button variant="secondary" onClick={() => void write(false)}>
                Use another card
              </Button>
              <Button variant="danger" onClick={() => void write(true)}>
                Write over it
              </Button>
            </>
          )}
          {step === "check" && error && <Button onClick={() => void write(false)}>Start over</Button>}
          {step === "done" && canLockCards() && (
            <Button variant="secondary" onClick={() => go("confirm_lock")}>
              Lock the card
            </Button>
          )}
          {step === "confirm_lock" && (
            <Button variant="danger" onClick={() => void lock()}>
              Lock for good
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-4">
        {error && <Alert tone="critical">{error}</Alert>}
        <p role="status" className={waiting ? "text-lg font-medium text-ink" : "text-base text-ink"}>
          {TELL[step]}
        </p>
      </div>
    </Dialog>
  );
}

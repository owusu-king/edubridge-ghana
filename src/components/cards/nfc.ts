"use client";

import { useSyncExternalStore } from "react";

/**
 * Web NFC, which only Chrome on Android has: on other phones cards are read with the camera (TAP-02). TypeScript does
 * not describe it yet, so what is used here is declared below.
 */
interface NfcRecord {
  recordType: string;
  data?: DataView;
  encoding?: string;
}
interface NfcReader {
  onreading: ((event: { message: { records: readonly NfcRecord[] } }) => void) | null;
  onreadingerror: (() => void) | null;
  scan(options: { signal: AbortSignal }): Promise<void>;
  write(
    message: { records: { recordType: "text"; data: string }[] },
    options: { overwrite: boolean; signal: AbortSignal },
  ): Promise<void>;
  makeReadOnly?(options: { signal: AbortSignal }): Promise<void>;
}

const readerClass = () => (window as unknown as { NDEFReader?: new () => NfcReader }).NDEFReader;
const never = () => () => {};

/** Whether this browser can use NFC at all; the phone may still have no chip, or have it turned off. */
export function useNfcSupported(): boolean {
  return useSyncExternalStore(
    never,
    () => !!readerClass(),
    () => false,
  );
}

/** What to tell someone when the phone's NFC could not be used. */
export function nfcProblem(error: unknown): string {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError")
    return "This phone does not let EduBridge use NFC. Allow it in the browser's settings for this site.";
  if (name === "NotSupportedError") return "This phone cannot read NFC cards.";
  if (name === "NotReadableError")
    return "NFC is turned off. Turn it on in the phone's settings, then try again.";
  return "The card could not be reached. Hold it still against the back of the phone and try again.";
}

/**
 * Listens for cards until `signal` is aborted. `onRead` gets each card's text; empty for a card that holds nothing
 * EduBridge can read. Must be started by a tap on the page, as the phone asks for permission the first time.
 */
export async function listenForCards(onRead: (text: string) => void, signal: AbortSignal): Promise<void> {
  const Reader = readerClass();
  if (!Reader) throw new DOMException("No Web NFC", "NotSupportedError");
  const reader = new Reader();
  reader.onreading = (event) => {
    const record = event.message.records.find((r) => r.recordType === "text" && r.data);
    onRead(record ? new TextDecoder(record.encoding ?? "utf-8").decode(record.data) : "");
  };
  reader.onreadingerror = () => onRead("");
  await reader.scan({ signal });
}

/** Writes text to the next card held to the phone. Refused for a card that already holds something, unless told. */
export async function writeToCard(text: string, overwrite: boolean, signal: AbortSignal): Promise<void> {
  const Reader = readerClass()!;
  await new Reader().write({ records: [{ recordType: "text", data: text }] }, { overwrite, signal });
}

export function canLockCards(): boolean {
  return "makeReadOnly" in (readerClass()?.prototype ?? {});
}

/** Makes the next card held to the phone read-only, for good. */
export async function lockCard(signal: AbortSignal): Promise<void> {
  await new (readerClass()!)().makeReadOnly!({ signal });
}

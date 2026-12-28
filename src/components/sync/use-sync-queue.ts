"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { indexedDbStore } from "@/lib/sync/indexeddb";
import type { OperationOutcome, SyncOperation } from "@/lib/sync/protocol";
import { useOnline } from "./use-online";
import { dismiss, enqueue, flush, listQueue, type QueuedOperation, type SyncStore } from "@/lib/sync/queue";

export type SyncAction = (
  slug: string,
  operations: SyncOperation[],
) => Promise<{ ok: true; outcomes: OperationOutcome[] } | { ok: false; message: string }>;

let store: SyncStore | null = null;
const browserStore = () => (store ??= indexedDbStore());

/**
 * One screen's offline changes: queued on the device, sent when there is a connection (on load, when the
 * browser comes back online, and every 30 seconds while anything waits), with the server's answers kept
 * for the person to decide.
 */
export function useSyncQueue(opts: { school: string; userId: string; scope: string; action: SyncAction }) {
  const { school, userId, scope, action } = opts;
  const [items, setItems] = useState<QueuedOperation[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastApplied, setLastApplied] = useState<QueuedOperation[]>([]);
  const [applied, setApplied] = useState<QueuedOperation[]>([]);
  const busy = useRef(false);
  /** Something was added while a batch was on its way: send again at once, not at the next half minute. */
  const again = useRef(false);
  const online = useOnline();

  const refresh = useCallback(async () => {
    if (!("indexedDB" in window)) return;
    setItems(await listQueue(browserStore(), { userId, school }, scope));
  }, [school, userId, scope]);

  const send = useCallback(async () => {
    if (!("indexedDB" in window) || !navigator.onLine) return;
    if (busy.current) {
      again.current = true;
      return;
    }
    busy.current = true;
    setSending(true);
    try {
      do {
        again.current = false;
        const summary = await flush(browserStore(), { userId, school }, async (operations) => {
          const answer = await action(school, operations);
          if (!answer.ok) {
            setError(answer.message);
            return [];
          }
          setError(null);
          return answer.outcomes;
        });
        const mine = summary.applied.filter((a) => a.scope === scope);
        if (summary.applied.length) setLastApplied(mine);
        if (mine.length) setApplied((before) => [...before, ...mine]);
        await refresh();
      } while (again.current && navigator.onLine);
    } finally {
      busy.current = false;
      setSending(false);
    }
  }, [action, refresh, school, scope, userId]);

  useEffect(() => {
    // Read the device's queue after mounting (IndexedDB is browser-only), then send what waits.
    const first = setTimeout(() => void refresh().then(send), 0);
    const reconnected = () => void send();
    window.addEventListener("online", reconnected);
    const timer = setInterval(() => void send(), 30_000);
    return () => {
      clearTimeout(first);
      window.removeEventListener("online", reconnected);
      clearInterval(timer);
    };
  }, [refresh, send]);

  const add = useCallback(
    async (op: Pick<QueuedOperation, "kind" | "payload" | "label">) => {
      const queued = await enqueue(browserStore(), { ...op, userId, school, scope });
      await refresh();
      void send();
      return queued;
    },
    [refresh, school, scope, send, userId],
  );

  const remove = useCallback(
    async (id: string) => {
      await dismiss(browserStore(), id);
      await refresh();
    },
    [refresh],
  );

  return {
    pending: items.filter((i) => i.state === "pending"),
    conflicts: items.filter((i) => i.state === "conflict"),
    rejected: items.filter((i) => i.state === "rejected"),
    /** The latest batch the server applied. */
    lastApplied,
    /** Everything it applied since this screen opened. */
    applied,
    online,
    sending,
    error,
    add,
    remove,
    send,
  };
}

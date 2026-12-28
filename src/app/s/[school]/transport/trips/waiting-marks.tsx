"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/components/attendance/offline";
import { useSyncQueue, type SyncAction } from "@/components/sync/use-sync-queue";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatCalendarDate } from "@/lib/format";
import type { QueuedOperation } from "@/lib/sync/queue";
import type { TripPayload } from "@/lib/transport";

/** Every trip's marks on this phone share one queue, so none is out of sight on another day's trip. */
export const TRIP_SCOPE = "transport:trips";
export type TripQueue = ReturnType<typeof useSyncQueue>;

export const payloadOf = (op: QueuedOperation) => op.payload as TripPayload;

/** Marks waiting on this phone, and marks the server did not accept, with why. */
export function WaitingMarks({ queue, online }: { queue: TripQueue; online: boolean }) {
  const waiting = queue.pending.length;
  // While connected a mark is on its way for a moment only: say something when it did not get through.
  const stuck = waiting > 0 && !queue.sending;
  return (
    <div className="space-y-3 empty:hidden">
      {(stuck || !online) && (
        <Alert>
          {!online && "No connection. Keep marking: "}
          {waiting > 0
            ? `${waiting} ${waiting === 1 ? "mark is" : "marks are"} kept on this phone${online ? " and will be sent again shortly." : " and sent when you are back online."}`
            : "marks are kept on this phone and sent when you are back online."}
        </Alert>
      )}
      {queue.error && online && <Alert tone="critical">{queue.error}</Alert>}
      {queue.rejected.length > 0 && (
        <Alert tone="critical">
          <p className="font-medium">
            {queue.rejected.length === 1 ? "One mark was" : `${queue.rejected.length} marks were`} not
            accepted.
          </p>
          <ul className="mt-2 space-y-2">
            {queue.rejected.map((op) => (
              <li key={op.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {op.label}, {formatCalendarDate(payloadOf(op).date)}:{" "}
                  {op.outcome?.status === "rejected" ? op.outcome.error.message : "Not accepted."}
                </span>
                <Button size="sm" variant="secondary" onClick={() => void queue.remove(op.id)}>
                  I have seen this
                </Button>
              </li>
            ))}
          </ul>
        </Alert>
      )}
    </div>
  );
}

/** On the list of trips: sends what waits on this phone, and shows what was not accepted. */
export function TripsWaiting({
  school,
  userId,
  action,
}: {
  school: string;
  userId: string;
  action: SyncAction;
}) {
  const queue = useSyncQueue({ school, userId, scope: TRIP_SCOPE, action });
  useEffect(registerServiceWorker, []);
  return <WaitingMarks queue={queue} online={queue.online} />;
}

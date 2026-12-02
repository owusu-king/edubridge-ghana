"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { useSyncQueue, type SyncAction } from "@/components/sync/use-sync-queue";
import type { QueuedOperation } from "@/lib/sync/queue";

/**
 * Students registered offline (2026-12-01; this replaced the separate registration page): the Add student form keeps a
 * child on this device when "Register offline" is ticked or there is no connection, and they are sent through the
 * sync protocol when the connection is back. The school gives the admission number and asks before adding a child
 * who may already be on record. Same queue (scope "students:register") as the page it replaced, so children waiting
 * from it are still sent.
 */
type Queue = ReturnType<typeof useSyncQueue>;

const QueueContext = createContext<Queue | null>(null);

export function RegistrationQueueProvider({
  school,
  userId,
  action,
  children,
}: {
  school: string;
  userId: string;
  action: SyncAction;
  children: ReactNode;
}) {
  const queue = useSyncQueue({ school, userId, scope: "students:register", action });
  const router = useRouter();
  // A child sent from this device is now on record: show them in the list.
  const applied = queue.lastApplied.map((op) => op.id).join();
  useEffect(() => {
    if (applied) router.refresh();
  }, [applied, router]);
  return <QueueContext.Provider value={queue}>{children}</QueueContext.Provider>;
}

/** The page's queue, or null outside a provider (people who cannot add students). */
export function useRegistrationQueue(): Queue | null {
  return useContext(QueueContext);
}

interface Duplicate {
  id: string;
  name: string;
  admissionNumber: string;
  status: string;
  dateOfBirth: string | null;
}

export type RegistrationPayload = Record<string, unknown> & { firstName?: string; lastName?: string };

const nameOf = (op: QueuedOperation) => {
  const p = op.payload as RegistrationPayload;
  return [p.firstName, p.lastName].filter(Boolean).join(" ") || op.label;
};

/**
 * What this device has registered offline: waiting to be sent, needing a decision, refused, or registered just now.
 * Shown only when there is something to show.
 */
export function DeviceRegistrations() {
  const queue = useRegistrationQueue();
  if (!queue) return null;
  const { pending, conflicts, rejected, lastApplied, error } = queue;
  if (!pending.length && !conflicts.length && !rejected.length && !lastApplied.length && !error) return null;

  /** A different child with the same name: send again, confirmed. */
  async function addAnyway(op: QueuedOperation) {
    await queue!.add({
      kind: "student.register",
      payload: { ...(op.payload as RegistrationPayload), confirmDuplicate: true },
      label: op.label,
    });
    await queue!.remove(op.id);
  }

  return (
    <section
      aria-label="Registered offline on this device"
      aria-live="polite"
      className="space-y-5 rounded-lg border border-line bg-surface px-4 py-4 sm:px-5"
    >
      {error && <Alert tone="critical">{error}</Alert>}
      {pending.length > 0 && (
        <div className="space-y-1.5">
          <h2 className="text-md font-semibold text-ink">Waiting to send ({pending.length})</h2>
          <p className="text-sm text-ink-3">Kept on this device; sent as soon as there is a connection.</p>
          <ul className="space-y-0.5 text-sm text-ink-2">
            {pending.map((op) => (
              <li key={op.id}>{nameOf(op)}</li>
            ))}
          </ul>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-md font-semibold text-ink">Already on record?</h2>
          {conflicts.map((op) => {
            const found =
              op.outcome?.status === "conflict"
                ? ((op.outcome.result.possibleDuplicates as Duplicate[]) ?? [])
                : [];
            return (
              <div key={op.id} className="space-y-2 rounded-lg border border-line-strong bg-subtle px-4 py-3">
                <p className="text-sm text-ink">
                  <strong>{nameOf(op)}</strong> may already be registered:
                </p>
                <ul className="text-sm text-ink-2">
                  {found.map((d) => (
                    <li key={d.id}>
                      {d.name}, {d.admissionNumber}
                      {d.dateOfBirth ? `, born ${d.dateOfBirth}` : ""}
                      {d.status !== "active" ? ` (${d.status})` : ""}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => void queue.remove(op.id)}
                  >
                    Same child: discard
                  </Button>
                  <Button type="button" size="sm" variant="secondary" onClick={() => void addAnyway(op)}>
                    Different child: register
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {rejected.length > 0 && (
        <div className="space-y-2">
          <h2 className="text-md font-semibold text-ink">Not registered</h2>
          {rejected.map((op) => (
            <div key={op.id} className="rounded-lg border border-line-strong px-4 py-3 text-sm">
              <p className="text-ink">
                <strong>{nameOf(op)}</strong>:{" "}
                {op.outcome?.status === "rejected"
                  ? (Object.values(op.outcome.error.fields ?? {})[0] ?? op.outcome.error.message)
                  : "Could not be registered."}
              </p>
              <button
                type="button"
                className="mt-1 font-medium text-accent underline"
                onClick={() => void queue.remove(op.id)}
              >
                Dismiss
              </button>
            </div>
          ))}
        </div>
      )}

      {lastApplied.length > 0 && (
        <div className="space-y-1.5">
          <h2 className="text-md font-semibold text-ink">Registered just now</h2>
          <ul className="space-y-0.5 text-sm text-ink-2">
            {lastApplied.map((op) => (
              <li key={op.id}>
                {nameOf(op)}
                {op.outcome?.status === "applied" ? `, ${String(op.outcome.result.admissionNumber)}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Dialog } from "@/components/ui/dialog";
import { cn } from "@/lib/cn";
import { EventActions } from "./event-controls";

/** An event as the month calendar shows it, with what its details window needs. */
export interface CalendarEvent {
  id: string;
  title: string;
  /** "Mon 7 Dec 2026, 08:00 to 15:00" */
  when: string;
  /** Start time shown on the chip ("08:00"), when it has one. */
  time: string | null;
  location: string | null;
  details: string | null;
  /** Who it is for, the reminder, who added it. */
  meta: string;
  cancelled: boolean;
  /** Over already: shown quieter than what is to come. */
  past: boolean;
  forms?: { href: Route; label: string };
  /** Present when the person may act on it (coming and not cancelled). */
  actions?: Parameters<typeof EventActions>[0];
}

/** A holiday or a term date, on its day. */
export interface CalendarNote {
  name: string;
  kind: "holiday" | "term";
}

/**
 * An event on the calendar: a chip in its day (or a row in the phone's list) that opens its details, with Edit and
 * the event's other actions.
 */
export function EventChip({ event, variant = "chip" }: { event: CalendarEvent; variant?: "chip" | "row" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${event.title}, ${event.when}${event.cancelled ? ", cancelled" : ""}`}
        className={cn(
          "w-full min-w-0 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-accent/40",
          variant === "chip"
            ? "flex items-baseline gap-1 rounded-md px-1.5 py-0.5 text-xs leading-5 font-medium"
            : "flex items-baseline gap-2 rounded-lg border border-line px-3 py-2.5 text-base",
          event.cancelled
            ? "bg-subtle text-ink-3 line-through"
            : event.past && variant === "chip"
              ? "bg-subtle text-ink-2 hover:bg-subtle/70"
              : variant === "chip"
                ? "bg-accent-soft text-accent hover:bg-accent-soft/60"
                : "bg-surface text-ink hover:bg-subtle/60",
        )}
      >
        {event.time && (
          <span
            className={cn("shrink-0 tabular-nums", variant === "chip" ? "opacity-80" : "text-sm text-ink-3")}
          >
            {event.time}
          </span>
        )}
        <span className="min-w-0 truncate">{event.title}</span>
      </button>
      <EventDetail event={event} open={open} onOpenChange={setOpen} />
    </>
  );
}

function EventDetail({
  event,
  open,
  onOpenChange,
}: {
  event: CalendarEvent;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={event.title}
      description={event.when}
      footer={event.actions ? <EventActions {...event.actions} /> : undefined}
    >
      <div className="space-y-3">
        {event.cancelled && <Badge tone="critical">Cancelled</Badge>}
        {event.location && <p className="text-base text-ink">{event.location}</p>}
        {event.details && <p className="text-base whitespace-pre-line text-ink-2">{event.details}</p>}
        <p className="text-sm text-ink-3">{event.meta}</p>
        {event.forms && (
          <Link
            href={event.forms.href}
            className="inline-flex text-sm font-medium text-accent hover:underline"
          >
            {event.forms.label}
          </Link>
        )}
      </div>
    </Dialog>
  );
}

/** A busy day's "+N more": the whole day in a window. */
export function DayMore({
  count,
  dayLabel,
  notes,
  events,
}: {
  count: number;
  dayLabel: string;
  notes: CalendarNote[];
  events: CalendarEvent[];
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full rounded-md px-1.5 text-left text-xs font-medium text-ink-3 transition-colors hover:bg-subtle hover:text-ink"
      >
        {count} more
      </button>
      {
        <Dialog open={open} onOpenChange={setOpen} title={dayLabel}>
          <div className="space-y-2">
            {notes.map((n) => (
              <p key={n.name} className={cn("text-sm", n.kind === "holiday" ? "text-caution" : "text-ink-2")}>
                {n.name}
              </p>
            ))}
            {events.map((e) => (
              <EventChip key={e.id} event={e} variant="row" />
            ))}
          </div>
        </Dialog>
      }
    </>
  );
}

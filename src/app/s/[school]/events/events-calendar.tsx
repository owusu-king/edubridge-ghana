import type { Route } from "next";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { listEvents, type EventRow } from "@/server/events/events";
import { listAudiences } from "@/server/messages/announcements";
import type { TenantContext } from "@/server/tenancy/service";
import { cn } from "@/lib/cn";
import { formatDateTime, todayIn } from "@/lib/format";
import { formatEventWhen, monthGrid } from "@/lib/events";
import { schoolPath } from "@/lib/routes";
import { cancelEventAction, createEventAction, updateEventAction } from "./actions";
import { DayMore, EventChip, type CalendarEvent, type CalendarNote } from "./calendar-controls";
import { NewEventDialog, type AudienceChoice } from "./event-controls";
import { reminderText } from "./event-list";
import { EventsBar } from "./events-bar";

/** Chips shown in a day before "N more". */
const PER_DAY = 3;
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const dayOfMonth = (iso: string) => Number(iso.slice(8, 10));
const longDay = (iso: string) =>
  new Intl.DateTimeFormat("en-GH", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));
const isWeekend = (iso: string) => [0, 6].includes(new Date(`${iso}T00:00:00Z`).getUTCDay());

/**
 * The school's month (2026-12-01): events, term dates and holidays on a Monday-first calendar. Days between terms are
 * shaded, today is marked, and each event opens its details (and, while it is still to come, Edit and its other
 * actions). On a phone the days show dots and the month's events are listed under the calendar.
 */
export async function EventsCalendar({ ctx, month }: { ctx: TenantContext; month: string }) {
  const slug = ctx.tenant.slug;
  const canManage = allowed(ctx, "events.manage");
  const canAsk = allowed(ctx, "consent.manage");
  const canSeeForms = allowed(ctx, "consent.view");
  const grid = monthGrid(month);
  const today = todayIn(ctx.tenant.timezone);
  const [list, audiences] = await Promise.all([
    listEvents(db(), ctx, { range: { from: grid.from, to: grid.to } }),
    canManage && allowed(ctx, "communication.send") ? listAudiences(db(), ctx) : [],
  ]);
  const choices: AudienceChoice[] = audiences.map((a) => ({
    value: `${a.audience}:${a.id ?? ""}`,
    label: a.label,
    families: a.families,
    withPush: a.withPush,
  }));
  const paused = ctx.billing.state === "limited";

  const toCalendar = (e: EventRow): CalendarEvent => {
    const open = !e.cancelled && e.endsOn >= today && (canManage || canAsk);
    return {
      id: e.id,
      title: e.title,
      when: formatEventWhen(e),
      time: e.startTime,
      location: e.location,
      details: e.details,
      meta: [
        e.audienceLabel,
        reminderText(e),
        e.remindedAt ? formatDateTime(e.remindedAt, ctx.tenant.timezone) : null,
        `added by ${e.by}`,
      ]
        .filter(Boolean)
        .join(" · "),
      cancelled: e.cancelled,
      past: e.endsOn < today,
      ...(e.forms > 0 && canSeeForms
        ? {
            forms: {
              href: schoolPath(slug, "events/forms") as Route,
              label: `${e.forms} consent ${e.forms === 1 ? "form" : "forms"}`,
            },
          }
        : {}),
      ...(open
        ? {
            actions: {
              title: e.title,
              consentHref: canAsk
                ? (`${schoolPath(slug, "events/forms")}?event=${e.id}` as Route)
                : undefined,
              edit: canManage
                ? {
                    action: updateEventAction.bind(null, slug, e.id),
                    audiences: choices,
                    smsPaused: paused,
                    values: {
                      title: e.title,
                      details: e.details,
                      location: e.location,
                      startsOn: e.startsOn,
                      endsOn: e.endsOn,
                      startTime: e.startTime,
                      endTime: e.endTime,
                      audience: `${e.audience}:${e.audienceId ?? ""}`,
                      reminder: e.reminder,
                      reminderDaysBefore: e.reminderDaysBefore,
                    },
                  }
                : undefined,
              cancel: canManage
                ? { action: cancelEventAction.bind(null, slug, e.id), forms: e.forms }
                : undefined,
            },
          }
        : {}),
    };
  };

  // Each day's events (an event of several days is on each of them) and its holidays and term dates.
  const events = new Map<string, CalendarEvent[]>();
  for (const e of list.events) {
    const item = toCalendar(e);
    for (const week of grid.weeks)
      for (const d of week)
        if (d >= e.startsOn && d <= e.endsOn) events.set(d, [...(events.get(d) ?? []), item]);
  }
  const notes = new Map<string, CalendarNote[]>();
  for (const c of list.calendar)
    for (const week of grid.weeks)
      for (const d of week)
        if (d >= c.startsOn && d <= c.endsOn)
          notes.set(d, [
            ...(notes.get(d) ?? []),
            { name: c.name, kind: c.kind === "holiday" ? "holiday" : "term" },
          ]);
  const inTerm = (d: string) => (list.terms ?? []).some((t) => d >= t.startsOn && d <= t.endsOn);
  const holiday = (d: string) => (notes.get(d) ?? []).some((n) => n.kind === "holiday");

  const href = (m: string) => `${schoolPath(slug, "events")}?month=${m}` as Route;
  const thisMonth = today.slice(0, 7);
  const monthDays = grid.weeks.flat().filter((d) => d.startsWith(month));
  const agenda = monthDays.filter((d) => events.has(d) || notes.has(d));

  return (
    <div className="space-y-4">
      <EventsBar
        slug={slug}
        access={ctx}
        current="month"
        actions={
          canManage && (
            <NewEventDialog
              action={createEventAction.bind(null, slug)}
              audiences={choices}
              smsPaused={paused}
            />
          )
        }
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-medium tracking-tight text-ink">{grid.label}</h2>
        <div className="flex items-center gap-1.5">
          <Link
            href={href(grid.previous)}
            aria-label="Previous month"
            className={buttonStyles("ghost", "sm", "w-8 px-0")}
          >
            <ChevronLeft aria-hidden="true" />
          </Link>
          <Link
            href={href(thisMonth)}
            aria-disabled={month === thisMonth}
            className={buttonStyles(
              "secondary",
              "sm",
              month === thisMonth ? "pointer-events-none opacity-50" : "",
            )}
          >
            Today
          </Link>
          <Link
            href={href(grid.next)}
            aria-label="Next month"
            className={buttonStyles("ghost", "sm", "w-8 px-0")}
          >
            <ChevronRight aria-hidden="true" />
          </Link>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-line bg-surface shadow-card">
        <table className="w-full table-fixed border-collapse" aria-label={grid.label}>
          <thead>
            <tr className="border-b border-line bg-band">
              {WEEKDAYS.map((w) => (
                <th
                  key={w}
                  scope="col"
                  className="py-2 text-center text-xs font-medium text-ink-3 sm:px-2 sm:text-left"
                >
                  <span className="sm:hidden" aria-hidden="true">
                    {w[0]}
                  </span>
                  <span className="max-sm:sr-only">{w}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.weeks.map((week) => (
              <tr key={week[0]} className="border-b border-line last:border-0">
                {week.map((d) => {
                  const outside = !d.startsWith(month);
                  const dayEvents = events.get(d) ?? [];
                  const dayNotes = notes.get(d) ?? [];
                  const isToday = d === today;
                  const shown = dayEvents.slice(0, PER_DAY);
                  const more = dayEvents.length - shown.length;
                  const brk = !inTerm(d) && !outside;
                  return (
                    <td
                      key={d}
                      className={cn(
                        "h-14 border-r border-line p-1 align-top last:border-r-0 sm:h-32 sm:p-1.5",
                        outside && "bg-subtle/40",
                        !outside && (brk || isWeekend(d)) && "bg-subtle/25",
                        !outside && holiday(d) && "bg-caution-soft/50",
                      )}
                    >
                      <div className="flex h-full min-w-0 flex-col gap-1">
                        <div className="flex items-center justify-between">
                          <time
                            dateTime={d}
                            aria-label={`${longDay(d)}${isToday ? ", today" : ""}`}
                            className={cn(
                              "inline-flex size-6 items-center justify-center rounded-full text-xs tabular-nums sm:text-sm",
                              isToday
                                ? "bg-action font-semibold text-on-action"
                                : outside
                                  ? "text-ink-3/70"
                                  : "text-ink-2",
                            )}
                          >
                            {dayOfMonth(d)}
                          </time>
                        </div>
                        {/* Phone: a dot for each kind of thing on the day; the list under the calendar has them. */}
                        <div className="flex justify-center gap-1 sm:hidden" aria-hidden="true">
                          {dayNotes.length > 0 && (
                            <span
                              className={cn("size-1.5 rounded-full", holiday(d) ? "bg-caution" : "bg-ink-3")}
                            />
                          )}
                          {dayEvents.length > 0 && <span className="size-1.5 rounded-full bg-accent" />}
                        </div>
                        <div className="hidden min-w-0 flex-col gap-0.5 sm:flex">
                          {dayNotes.map((n) => (
                            <p
                              key={n.name}
                              title={n.name}
                              className={cn(
                                "truncate px-1.5 text-xs leading-5",
                                n.kind === "holiday" ? "text-caution" : "font-medium text-ink-2",
                              )}
                            >
                              {n.name}
                            </p>
                          ))}
                          {shown.map((e) => (
                            <EventChip key={e.id} event={e} />
                          ))}
                          {more > 0 && (
                            <DayMore count={more} dayLabel={longDay(d)} notes={dayNotes} events={dayEvents} />
                          )}
                        </div>
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3" aria-hidden="true">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-accent-soft ring-1 ring-accent/30" /> Event
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-caution-soft ring-1 ring-caution/30" /> Holiday
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-subtle ring-1 ring-line" /> Weekend or between terms
        </span>
      </p>

      {/* Phone: the month's days with something on them, in order. */}
      <section aria-label={`${grid.label}, day by day`} className="space-y-3 sm:hidden">
        {agenda.length === 0 ? (
          <p className="text-sm text-ink-3">Nothing this month.</p>
        ) : (
          agenda.map((d) => (
            <div key={d} className="space-y-1.5">
              <h3 className={cn("text-sm font-medium", d === today ? "text-accent" : "text-ink-2")}>
                {longDay(d)}
                {d === today ? " · today" : ""}
              </h3>
              {(notes.get(d) ?? []).map((n) => (
                <p
                  key={n.name}
                  className={cn("text-sm", n.kind === "holiday" ? "text-caution" : "text-ink-3")}
                >
                  {n.name}
                </p>
              ))}
              {(events.get(d) ?? []).map((e) => (
                <EventChip key={e.id} event={e} variant="row" />
              ))}
            </div>
          ))
        )}
      </section>
    </div>
  );
}

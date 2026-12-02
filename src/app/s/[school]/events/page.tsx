import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, List } from "lucide-react";
import { cn } from "@/lib/cn";
import { parseMonth } from "@/lib/events";
import { todayIn } from "@/lib/format";
import { schoolPath } from "@/lib/routes";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { EventsView } from "./event-list";
import { EventsCalendar } from "./events-calendar";

export const metadata: Metadata = { title: "Events" };

/**
 * The school's calendar (EVT-01): a month of events, term dates and holidays (2026-12-01), or the coming events as a
 * list (`?view=list`).
 */
export default async function EventsPage({
  params,
  searchParams,
}: {
  params: Promise<{ school: string }>;
  searchParams: Promise<{ month?: string; view?: string }>;
}) {
  const [{ school }, search] = await Promise.all([params, searchParams]);
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "events.view")) notFound();
  const list = search.view === "list";
  const base = schoolPath(ctx.tenant.slug, "events");
  const option = (current: boolean) =>
    cn(
      "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-sm transition-colors",
      current ? "bg-subtle font-medium text-ink" : "text-ink-3 hover:bg-subtle/60 hover:text-ink",
    );
  return (
    <div className="space-y-5">
      <nav aria-label="Show events as" className="inline-flex gap-0.5 rounded-lg border border-line p-0.5">
        <Link
          href={(search.month ? `${base}?month=${search.month}` : base) as Route}
          aria-current={list ? undefined : "page"}
          className={option(!list)}
        >
          <CalendarDays aria-hidden="true" className="size-3.5" />
          Month
        </Link>
        <Link
          href={`${base}?view=list` as Route}
          aria-current={list ? "page" : undefined}
          className={option(list)}
        >
          <List aria-hidden="true" className="size-3.5" />
          List
        </Link>
      </nav>
      {list ? (
        <EventsView ctx={ctx} past={false} />
      ) : (
        <EventsCalendar ctx={ctx} month={parseMonth(search.month, todayIn(ctx.tenant.timezone))} />
      )}
    </div>
  );
}

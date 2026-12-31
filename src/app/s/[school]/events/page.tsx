import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseMonth } from "@/lib/events";
import { todayIn } from "@/lib/format";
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
  if (search.view === "list") return <EventsView ctx={ctx} past={false} />;
  return <EventsCalendar ctx={ctx} month={parseMonth(search.month, todayIn(ctx.tenant.timezone))} />;
}

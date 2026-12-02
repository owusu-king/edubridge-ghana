import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { allowed } from "@/server/authz/permissions";
import { requireTenant } from "@/web/auth";
import { EventsView } from "../event-list";

export const metadata: Metadata = { title: "Past events" };

export default async function PastEventsPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const { ctx } = await requireTenant(school);
  // Checked here as well as in the layout: Next renders both at once, and a refused data read would be logged.
  if (!allowed(ctx, "events.view")) notFound();
  return <EventsView ctx={ctx} past />;
}

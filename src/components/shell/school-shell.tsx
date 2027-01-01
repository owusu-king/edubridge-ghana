import type { ReactNode } from "react";
import { accentStyleSheet, schoolLogoUrl } from "@/lib/branding";
import { formatCalendarDate, formatDateTime } from "@/lib/format";
import { allowed } from "@/server/authz/permissions";
import { db } from "@/server/db/client";
import { isPlatformAdmin } from "@/server/platform/service";
import { getLiveSupportGrant } from "@/server/support/access";
import { getBranding } from "@/server/tenancy/branding";
import { listUserSchools, type TenantContext } from "@/server/tenancy/service";
import { leaveDemo } from "@/app/actions/leave-demo";
import { signOut } from "@/app/actions/sign-out";
import { AppShell } from "./app-shell";

/**
 * A school's frame: its sidebar, its brand colour, and the notice that belongs above every page (support
 * access, demo school, an overdue EduBridge invoice). Used by the school's own pages and by the account
 * pages, which keep the school the person came from around them.
 */
export async function SchoolShell({
  user,
  ctx,
  children,
}: {
  user: { id: string; name: string; email: string };
  ctx: TenantContext;
  children: ReactNode;
}) {
  const [schools, platformAdmin, supportGrant, branding] = await Promise.all([
    listUserSchools(db(), user.id),
    isPlatformAdmin(db(), user.id),
    getLiveSupportGrant(db(), ctx),
    getBranding(db(), ctx),
  ]);
  const until = (date: Date) => formatDateTime(date, ctx.tenant.timezone);
  const seesBilling = allowed(ctx, "plan.view") || allowed(ctx, "fees.view");
  const notice = ctx.support ? (
    <>
      <strong className="font-semibold">You are here as EduBridge support</strong> until{" "}
      {until(ctx.support.expiresAt)}. Everything you open or change is recorded and shown to the Proprietor.
    </>
  ) : supportGrant ? (
    <>
      <strong className="font-semibold">EduBridge support can open this school</strong> until{" "}
      {until(supportGrant.expiresAt)}. End it under Settings, Support access.
    </>
  ) : ctx.demoVisitor ? (
    <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
      <span>
        <strong className="font-semibold">Demo school.</strong> All data is made up. Registers you save stay
        on this device; other changes are off.
      </span>
      <span className="flex items-center gap-4">
        <form action={leaveDemo.bind(null, true)}>
          <button type="submit" className="font-medium underline underline-offset-2 hover:no-underline">
            Book a demo
          </button>
        </form>
        <form action={leaveDemo.bind(null, false)}>
          <button type="submit" className="font-medium underline underline-offset-2 hover:no-underline">
            Leave the demo
          </button>
        </form>
      </span>
    </span>
  ) : ctx.tenant.isDemo ? (
    <>
      <strong className="font-semibold">Demo school.</strong> All data is made up. No messages are sent and
      families cannot sign in.
    </>
  ) : seesBilling && ctx.billing.state === "limited" ? (
    <>
      <strong className="font-semibold">SMS to families are paused.</strong> An EduBridge invoice is overdue.
      SMS resume once it is paid.
    </>
  ) : seesBilling && ctx.billing.state === "grace" && ctx.billing.graceEndsOn ? (
    <>
      <strong className="font-semibold">An EduBridge invoice is overdue.</strong> SMS to families will pause
      after {formatCalendarDate(ctx.billing.graceEndsOn)} unless it is paid.
    </>
  ) : undefined;
  // The school's accent colour (contrast-checked when saved) replaces EduBridge blue throughout.
  const accent = accentStyleSheet(branding.brandColor);
  return (
    <>
      {accent && <style>{accent}</style>}
      <AppShell
        area={{
          kind: "school",
          school: {
            slug: ctx.tenant.slug,
            name: ctx.tenant.name,
            logoUrl: schoolLogoUrl(ctx.tenant.slug, branding.logoFileId),
            nameLead: branding.nameLead,
          },
          schools: schools.map(({ slug, name }) => ({ slug, name })),
          roles: ctx.roles,
          features: ctx.features,
          // Read-only modules (ENT-08) keep their pages in the navigation; only the state crosses to the client.
          modules: Object.fromEntries(Object.entries(ctx.modules).map(([id, m]) => [id, { state: m.state }])),
        }}
        user={{ name: user.name, email: user.email }}
        isPlatformAdmin={platformAdmin}
        signOut={signOut}
        notice={notice}
        quietNotice={!ctx.support && !supportGrant && (ctx.demoVisitor || ctx.tenant.isDemo)}
      >
        {children}
      </AppShell>
    </>
  );
}
